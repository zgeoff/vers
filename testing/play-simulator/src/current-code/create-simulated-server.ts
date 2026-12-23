import { readCurrentContentVersion } from '@vers/content-registry';
import { OFFLINE_PROGRESS_CAP_MS } from '@vers/contract-activity';
import { createDB } from '@vers/db';
import type { DB } from '@vers/db';
import { resolveServiceURL } from '@vers/mock-services';
import { buildKeysMockHandlers, mockKeysService } from '@vers/mock-services/keys';
import { runCheckpointSweep } from '@vers/scripts/run-checkpoint-sweep';
import { startStubS3 } from '@vers/scripts/start-stub-s3';
import { updateParkedActivities } from '@vers/scripts/update-parked-activities';
import { createActivityService } from '@vers/service-activity';
import { createAvatarService } from '@vers/service-avatar/create-avatar-service';
import { createReplayService, runReplayIteration } from '@vers/service-replay';
import { upsertSimVersion } from '@vers/sim-registry';
import { S3Client } from 'bun';
import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import { HttpResponse } from 'msw';
import invariant from 'tiny-invariant';
import { network } from '../mocks/network';
import type { CheckAnswer, UpdatePart } from '../types';
import { applySimulatedNow } from './apply-simulated-now';
import { ENGINE_HASH, NEXT_ENGINE_HASH, OLD_CHECKER_URL } from './constants';
import { createOldCheckerHandler } from './create-old-checker-handler';
import { createStallGate } from './create-stall-gate';
import { updateCurrentContent } from './update-current-content';
import { updateFromGameCopy } from './update-from-game-copy';
import { writeGameCopy } from './write-game-copy';
import { writeNextContent } from './write-next-content';

const OUTAGE_CALLS = 10;

const CHECK_ANSWERS = {
  backedOff: 'failed',
  idle: 'nothing-to-check',
  matched: 'paid',
  parked: 'held',
  quarantined: 'held',
  rejected: 'refused',
  unconfirmedDivergence: 'check-again',
} as const;

// one server can have several players, who each have a laptop
type RequestSender = string;

interface IdleState {
  readonly hadWork: boolean;
  readonly stuckRequests: number;
}

export interface SimulatedServer {
  readonly db: Kysely<DB>;
  readonly finishStalled: () => void;

  // the most play that counts from one time away
  readonly offlineLimitMs: number;

  readonly breakService: () => void;

  // the rules that fights already began under come out differently from now on
  readonly changePastRules: (nowMs: number) => Promise<void>;

  // the server takes no more play from tabs that were opened before the update
  readonly endOldRules: (nowMs: number) => Promise<void>;
  readonly readTabEngine: () => string;
  readonly replaceSecrets: (nowMs: number) => Promise<void>;
  readonly shipUpdate: (nowMs: number, part: UpdatePart) => Promise<void>;
  readonly cleanUp: (nowMs: number) => Promise<void>;

  // each step is one answer from the database
  readonly failNextCheck: (steps: number, nowMs: number) => Promise<void>;
  readonly restoreService: () => void;
  readonly rollBack: (nowMs: number, avatarID: string) => Promise<void>;
  readonly keepCopy: (nowMs: number, avatarID: string) => Promise<void>;

  // plays on what the checker remembers of each half-checked fight, so it no longer matches
  readonly spoilCachedFights: (nowMs: number, avatarID: string) => Promise<void>;

  // has a checker that lacks the fight's engine take the next fight in line
  readonly holdNext: (nowMs: number) => Promise<void>;
  readonly releaseHeld: (nowMs: number) => Promise<void>;

  readonly isStallUnspent: () => boolean;
  readonly restart: (nowMs: number) => Promise<void>;

  // drops what the verifier remembers between fights, which it keys by an ID that worlds repeat
  readonly removeCachedFights: () => void;
  readonly sendAccountRequest: (request: Request, nowMs: number) => Promise<Response>;
  readonly sendRequest: (
    request: Request,
    nowMs: number,
    sender: RequestSender,
  ) => Promise<Response>;
  readonly setNow: (nowMs: number) => Promise<void>;
  readonly settle: (nowMs: number) => Promise<void>;
  readonly settleOne: (nowMs: number) => Promise<CheckAnswer>;
  readonly judgeByNewestRules: (nowMs: number, avatarID: string) => Promise<void>;
  readonly readCheckingServer: () => number;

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

// long enough that every fight paid for so far is old enough to clear out
const CLEAN_UP_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const SPOILED_BY_MS = 600_000;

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
    providerURL: OLD_CHECKER_URL,
    retentionDays: 3650,
  });

  // the caller decides when the verifier runs, so an append never wakes it
  const gate = createStallGate();
  const gatedDB = db.withPlugin(gate.plugin);

  const startActivityService = (secretVersion: number) =>
    createActivityService({
      db: gatedDB,
      keyVersion: secretVersion,
      secretVersion,
      simTimeCapMs: offlineLimitMs,
      wakeSignal: AbortSignal.abort(),
    });

  let activityService = await startActivityService(1);
  const avatarService = await createAvatarService({ db });

  let serverStarts = 0;

  // each start gets a number, so a test can tell which one did the work
  const startReplayService = async () => {
    const service = await createReplayService({ db: gatedDB });

    serverStarts += 1;

    return { ...service, start: serverStarts };
  };

  let replayService = await startReplayService();

  let checkingServer = 0;
  let checkerEngine = ENGINE_HASH;
  let tabEngine = ENGINE_HASH;
  let databaseNowMs: null | number = null;
  let running = 0;
  let runningRequests = 0;
  let failedCalls = 0;
  let stall: null | { readonly sender: RequestSender; readonly steps: number } = null;
  let anyStalled = Promise.withResolvers<void>();
  let tail: Promise<unknown> = Promise.resolve();

  // the service remembers what it read, so a change to what it runs on needs a new one
  const restartActivityService = async (secretVersion: number): Promise<void> => {
    await activityService.stop();

    activityService = await startActivityService(secretVersion);
  };

  const runCheck = async () => {
    const service = replayService;

    const outcome = await runReplayIteration(
      { ...service.resources, simVersion: checkerEngine },
      service.resources.cache,
    );

    if (outcome.kind !== 'idle') {
      checkingServer = service.start;
    }

    return outcome;
  };

  const runDrain = async (source: 'boot' | 'poke'): Promise<void> => {
    const service = replayService;

    const checked = await service.drain(source);

    if (checked > 0) {
      checkingServer = service.start;
    }
  };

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
    changePastRules: (nowMs) =>
      runInOrder(nowMs, async () => {
        await updateCurrentContent(db);
        await restartActivityService(1);
      }),
    endOldRules: (nowMs) => runInOrder(nowMs, () => updateEngineStatus('pruned')),
    readTabEngine: () => tabEngine,
    replaceSecrets: (nowMs) => runInOrder(nowMs, () => restartActivityService(2)),
    shipUpdate: (nowMs, part) =>
      runInOrder(nowMs, async () => {
        tabEngine = NEXT_ENGINE_HASH;

        if (part === 'tabs') {
          return;
        }

        network.use(createOldCheckerHandler(replayService.resources));

        await writeNextContent(db);

        await upsertSimVersion(db, {
          bunVersion: Bun.version,
          engineHash: NEXT_ENGINE_HASH,
          imageRef: 'play-simulator-next',
          maxContentVersion: '1000000',
          providerURL: 'http://127.0.0.1:1',
          retentionDays: 3650,
        });

        checkerEngine = NEXT_ENGINE_HASH;
      }),
    breakService: () => {
      failedCalls = 0;

      network.use(
        mockKeysService.deriveScopeSecret.handler(() => {
          failedCalls += 1;

          return HttpResponse.error();
        }),
      );
    },
    cleanUp: (nowMs) =>
      runInOrder(nowMs, async () => {
        const store = startStubS3();

        const bucket = new S3Client({
          accessKeyId: 'stub-access-key',
          bucket: store.bucket,
          endpoint: store.endpoint,
          secretAccessKey: 'stub-secret-key',
        });

        const now = new Date(nowMs + CLEAN_UP_AFTER_MS);

        const swept = await runCheckpointSweep({ bucket, db }, { apply: true, limit: 500, now });

        invariant(swept.archived > 0, 'a clean-up needs a fight that is ready to clear out');
      }),
    failNextCheck: (steps, nowMs) =>
      runInOrder(nowMs, async () => {
        gate.armFailure(steps);

        await runCheck();

        invariant(gate.disarm() === 0, 'the check ended before the step it was to fail at');
      }),
    finishStalled: () => {
      invariant(gate.isStalled(), 'no work stalled, so the test acted out nothing');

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
    isStallUnspent: () => stall !== null,

    // a server that starts looks for play that was saved and never checked
    restart: (nowMs) =>
      runInOrder(nowMs, async () => {
        await replayService.stop();

        replayService = await startReplayService();

        await runDrain('boot');
      }),
    removeCachedFights: () => {
      replayService.resources.cache.stopAll();
    },
    restoreService: () => {
      invariant(failedCalls >= OUTAGE_CALLS, 'an outage lasts for ten failed calls');

      network.use(...buildKeysMockHandlers(resolveServiceURL('keys')));
    },
    rollBack: (nowMs, avatarID) => runInOrder(nowMs, () => updateFromGameCopy(db, avatarID)),
    keepCopy: (nowMs, avatarID) => runInOrder(nowMs, () => writeGameCopy(db, avatarID)),
    sendAccountRequest: (request, nowMs) =>
      runInOrder(nowMs, () => avatarService.app.handle(request)),
    sendRequest: runRequest,
    setNow: (nowMs) => runInOrder(nowMs, () => {}),
    settle: (nowMs) =>
      runInOrder(nowMs, async () => {
        if (checkerEngine === ENGINE_HASH) {
          await runDrain('poke');

          return;
        }

        let outcome = await runCheck();

        while (outcome.kind !== 'idle') {
          outcome = await runCheck();
        }
      }),
    settleOne: (nowMs) =>
      runInOrder(nowMs, async () => {
        const outcome = await runCheck();

        return CHECK_ANSWERS[outcome.kind];
      }),
    judgeByNewestRules: (nowMs, avatarID) =>
      runInOrder(nowMs, async () => {
        const contentVersion = await readCurrentContentVersion(db);

        invariant(contentVersion !== undefined, 'the migrations publish the first rules');

        const moved = await db
          .updateTable('activities')
          .set({ contentVersion })
          .where('avatarId', '=', avatarID)
          .where('verifiedHead', '=', 0)
          .executeTakeFirst();

        invariant(moved.numUpdatedRows > 0n, 'no fight waits to be checked');
      }),
    readCheckingServer: () => checkingServer,
    spoilCachedFights: (nowMs, avatarID) =>
      runInOrder(nowMs, async () => {
        const fights = await db
          .selectFrom('activities')
          .select('id')
          .where('avatarId', '=', avatarID)
          .execute();

        const cached = fights.flatMap((fight) => replayService.resources.cache.get(fight.id) ?? []);

        invariant(cached.length > 0, 'the checker remembers no fight that it checked in part');

        for (const entry of cached) {
          await entry.driver.advanceToDuration(SPOILED_BY_MS);
        }
      }),
    stallNextCheck: async (steps, nowMs) => {
      await runInOrder(
        nowMs,
        async () => {
          await runCheck();
        },
        () => steps,
      );
    },
    stallNextRequest: (sender, steps) => {
      invariant(stall === null, 'another request is still to stall');

      stall = { sender, steps };
    },
    stop: async () => {
      gate.release();

      await activityService.stop();
      await avatarService.stop();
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
