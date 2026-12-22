import { createDB } from '@vers/db';
import type { DB } from '@vers/db';
import { createActivityService } from '@vers/service-activity';
import { createReplayService, runReplayIteration } from '@vers/service-replay';
import { upsertSimVersion } from '@vers/sim-registry';
import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import { applySimulatedNow } from './apply-simulated-now';
import { ENGINE_HASH } from './constants';

export interface SimulatedServer {
  readonly db: Kysely<DB>;

  // drops what the verifier remembers between fights, which it keys by an ID that worlds repeat
  readonly removeCachedFights: () => void;
  readonly sendRequest: (request: Request, nowMs: number) => Promise<Response>;
  readonly setNow: (nowMs: number) => Promise<void>;
  readonly settle: (nowMs: number) => Promise<void>;
  readonly settleOne: (nowMs: number) => Promise<void>;
  readonly stop: () => Promise<void>;

  // answers whether there was any work to wait for
  readonly waitUntilIdle: () => Promise<boolean>;
}

// The real activity service and the real verifier, on one database whose clock the caller moves.
export async function createSimulatedServer(databaseURL: string): Promise<SimulatedServer> {
  await applySimulatedNow(databaseURL);

  const db = createDB({
    databaseURL,
    resumeDetection: false,
    searchPath: 'public, pg_catalog',
  });

  await upsertSimVersion(db, {
    bunVersion: Bun.version,
    engineHash: ENGINE_HASH,
    imageRef: 'play-simulator',
    maxContentVersion: '1000000',
    providerURL: 'http://127.0.0.1:1',
    retentionDays: 3650,
  });

  // the caller decides when the verifier runs, so an append never wakes it
  const activityService = await createActivityService({ db, wakeSignal: AbortSignal.abort() });
  const replayService = await createReplayService({ db });

  let databaseNowMs: null | number = null;
  let requestsAtNow = 0;
  let running = 0;
  let tail: Promise<unknown> = Promise.resolve();

  const updateDatabaseNow = async (nowMs: number): Promise<void> => {
    requestsAtNow = databaseNowMs === nowMs ? requestsAtNow + 1 : 0;
    databaseNowMs = nowMs;

    // two rows never share a creation time in production, and reads that pick the latest rely on it
    await sql`
      update simulated_clock
      set at = to_timestamp(${nowMs}::float8 / 1000) + ${requestsAtNow}::int * interval '1 microsecond'
    `.execute(db);
  };

  // one request at a time, in the order they were sent, so a seed always meets the same database
  const runInOrder = <T>(nowMs: number, work: () => Promise<T> | T): Promise<T> => {
    const previous = tail;

    const runTurn = async (): Promise<T> => {
      await Promise.allSettled([previous]);

      try {
        await updateDatabaseNow(nowMs);

        return await work();
      } finally {
        running -= 1;
      }
    };

    running += 1;

    const turn = runTurn();

    tail = turn;

    return turn;
  };

  return {
    db,
    removeCachedFights: () => {
      replayService.resources.cache.stopAll();
    },
    sendRequest: (request, nowMs) => runInOrder(nowMs, () => activityService.app.handle(request)),
    setNow: (nowMs) => runInOrder(nowMs, () => {}),
    settle: (nowMs) =>
      runInOrder(nowMs, async () => {
        await replayService.drain('poke');
      }),
    settleOne: (nowMs) =>
      runInOrder(nowMs, async () => {
        await runReplayIteration(replayService.resources, replayService.resources.cache);
      }),
    stop: async () => {
      await activityService.stop();
      await replayService.stop();
      await db.destroy();
    },
    waitUntilIdle: async () => {
      if (running === 0) {
        return false;
      }

      await Promise.allSettled([tail]);

      return true;
    },
  };
}
