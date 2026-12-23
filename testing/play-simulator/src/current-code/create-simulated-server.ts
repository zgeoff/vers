import { OFFLINE_PROGRESS_CAP_MS } from '@vers/contract-activity';
import { createDB } from '@vers/db';
import type { DB } from '@vers/db';
import { updateParkedActivities } from '@vers/scripts/update-parked-activities';
import { createActivityService } from '@vers/service-activity';
import { createReplayService, runReplayIteration } from '@vers/service-replay';
import { upsertSimVersion } from '@vers/sim-registry';
import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import { applySimulatedNow } from './apply-simulated-now';
import { ENGINE_HASH } from './constants';

export interface SimulatedServer {
  readonly db: Kysely<DB>;

  // the most play that counts from one time away
  readonly offlineLimitMs: number;

  // has a checker that lacks the fight's engine take the next fight in line
  readonly holdNext: (nowMs: number) => Promise<void>;
  readonly releaseHeld: (nowMs: number) => Promise<void>;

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

interface SimulatedServerOptions {
  readonly offlineLimitMs?: number;
}

// The real activity service and the real verifier, on one database whose clock the caller moves.
export async function createSimulatedServer(
  databaseURL: string,
  options: SimulatedServerOptions = {},
): Promise<SimulatedServer> {
  const offlineLimitMs = options.offlineLimitMs ?? OFFLINE_PROGRESS_CAP_MS;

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
  const activityService = await createActivityService({
    db,
    simTimeCapMs: offlineLimitMs,
    wakeSignal: AbortSignal.abort(),
  });

  const replayService = await createReplayService({ db });

  let databaseNowMs: null | number = null;
  let running = 0;
  let tail: Promise<unknown> = Promise.resolve();

  const updateDatabaseNow = async (nowMs: number): Promise<void> => {
    if (databaseNowMs === nowMs) {
      return;
    }

    databaseNowMs = nowMs;

    await sql`update simulated_clock set at = to_timestamp(${nowMs}::float8 / 1000)`.execute(db);
    await sql`select setval('simulated_tick', 1)`.execute(db);
  };

  const updateEngineStatus = async (status: 'active' | 'pruned'): Promise<void> => {
    await db
      .updateTable('simVersions')
      .set({ status })
      .where('engineHash', '=', ENGINE_HASH)
      .execute();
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
    holdNext: (nowMs) =>
      runInOrder(nowMs, async () => {
        await updateEngineStatus('pruned');

        await runReplayIteration(
          { ...replayService.resources, simVersion: 'a-later-engine' },
          replayService.resources.cache,
        );

        await updateEngineStatus('active');
      }),
    offlineLimitMs,
    releaseHeld: (nowMs) =>
      runInOrder(nowMs, async () => {
        await updateParkedActivities(db);
      }),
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
