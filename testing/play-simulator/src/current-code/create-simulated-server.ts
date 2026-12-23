import { OFFLINE_PROGRESS_CAP_MS } from '@vers/contract-activity';
import { createDB } from '@vers/db';
import type { DB } from '@vers/db';
import { updateParkedActivities } from '@vers/scripts/update-parked-activities';
import { createActivityService } from '@vers/service-activity';
import { createReplayService, runReplayIteration } from '@vers/service-replay';
import { upsertSimVersion } from '@vers/sim-registry';
import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { DeviceName } from '../types';
import { applySimulatedNow } from './apply-simulated-now';
import { ENGINE_HASH } from './constants';
import { createStallGate } from './create-stall-gate';

type RequestSender = 'meddler' | DeviceName;

interface IdleState {
  readonly hadWork: boolean;
  readonly stuckRequests: number;
}

export interface SimulatedServer {
  readonly db: Kysely<DB>;
  readonly finishStalled: () => void;

  // the most play that counts from one time away
  readonly offlineLimitMs: number;

  // has a checker that lacks the fight's engine take the next fight in line
  readonly holdNext: (nowMs: number) => Promise<void>;
  readonly releaseHeld: (nowMs: number) => Promise<void>;

  // drops what the verifier remembers between fights, which it keys by an ID that worlds repeat
  readonly removeCachedFights: () => void;
  readonly sendRequest: (
    request: Request,
    nowMs: number,
    sender: RequestSender,
  ) => Promise<Response>;
  readonly setNow: (nowMs: number) => Promise<void>;
  readonly settle: (nowMs: number) => Promise<void>;
  readonly settleOne: (nowMs: number) => Promise<void>;

  // each step is one answer from the database
  readonly stallNextCheck: (steps: number, nowMs: number) => Promise<void>;
  readonly stallNextRequest: (sender: RequestSender, steps: number) => void;
  readonly stop: () => Promise<void>;

  // answers how many requests can't finish before the stalled work does, and whether there was any
  // other work to wait for
  readonly waitUntilIdle: () => Promise<IdleState>;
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
  const gate = createStallGate();
  const gatedDB = db.withPlugin(gate.plugin);

  const activityService = await createActivityService({
    db: gatedDB,
    simTimeCapMs: offlineLimitMs,
    wakeSignal: AbortSignal.abort(),
  });

  const replayService = await createReplayService({ db: gatedDB });

  let databaseNowMs: null | number = null;
  let running = 0;
  let runningRequests = 0;
  let stall: null | { readonly sender: RequestSender; readonly steps: number } = null;
  let anyStalled = Promise.withResolvers<void>();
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

  // one piece of work at a time, in the order they were sent, so a seed always meets the same
  // database; work that stalls lets the next in line start
  const runInOrder = <T>(
    nowMs: number,
    work: () => Promise<T> | T,
    stallSteps: () => null | number = () => null,
    onDone: (unusedSteps: number) => void = () => {},
  ): Promise<T> => {
    const previous = tail;
    const stalled = Promise.withResolvers<void>();

    const runTurn = async (): Promise<T> => {
      await Promise.allSettled([previous]);

      try {
        await updateDatabaseNow(nowMs);

        const steps = stallSteps();

        if (steps !== null) {
          gate.arm(steps, () => {
            stalled.resolve();
            anyStalled.resolve();
          });
        }

        const result = await work();

        if (steps !== null) {
          onDone(gate.disarm());
        }

        return result;
      } finally {
        running -= 1;
      }
    };

    running += 1;

    const turn = runTurn();

    tail = Promise.race([Promise.allSettled([turn]), stalled.promise]);

    return turn;
  };

  const runRequest = async (request: Request, nowMs: number, sender: RequestSender) => {
    runningRequests += 1;

    try {
      return await runInOrder(
        nowMs,
        () => activityService.app.handle(request),
        () => {
          if (stall?.sender !== sender) {
            return null;
          }

          const steps = stall.steps;

          stall = null;

          return steps;
        },
        (unusedSteps) => {
          if (unusedSteps > 0) {
            stall = { sender, steps: unusedSteps };
          }
        },
      );
    } finally {
      runningRequests -= 1;
    }
  };

  // the stalled work can hold a row that the work behind it needs
  const probeWaiting = async (): Promise<boolean> => {
    const waiting = await sql`
      select 1 from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'
    `.execute(db);

    return waiting.rows.length > 0;
  };

  return {
    db,
    finishStalled: () => {
      stall = null;

      gate.release();

      anyStalled = Promise.withResolvers<void>();
    },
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
    sendRequest: runRequest,
    setNow: (nowMs) => runInOrder(nowMs, () => {}),
    settle: (nowMs) =>
      runInOrder(nowMs, async () => {
        await replayService.drain('poke');
      }),
    settleOne: (nowMs) =>
      runInOrder(nowMs, async () => {
        await runReplayIteration(replayService.resources, replayService.resources.cache);
      }),
    stallNextCheck: async (steps, nowMs) => {
      await runInOrder(
        nowMs,
        async () => {
          await runReplayIteration(replayService.resources, replayService.resources.cache);
        },
        () => steps,
      );
    },
    stallNextRequest: (sender, steps) => {
      stall = { sender, steps };
    },
    stop: async () => {
      gate.release();

      await activityService.stop();
      await replayService.stop();
      await db.destroy();
    },
    waitUntilIdle: async () => {
      if (running === 0) {
        return { hadWork: false, stuckRequests: 0 };
      }

      if (!gate.isStalled()) {
        await Promise.race([Promise.allSettled([tail]), anyStalled.promise]);

        return { hadWork: true, stuckRequests: 0 };
      }

      const isWaiting = await probeWaiting();

      const isStuck = running === 1 || isWaiting;

      return { hadWork: !isStuck, stuckRequests: runningRequests };
    },
  };
}
