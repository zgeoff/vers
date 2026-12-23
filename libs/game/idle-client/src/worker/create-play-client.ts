import type { ActivityData } from '@vers/contract-activity';
import { OFFLINE_PROGRESS_CAP_MS } from '@vers/contract-activity';
import type { Simulation } from '@vers/idle-core';
import { ActivityFailureAction, SIMULATION_TIMESTEP_MS, createSimulation } from '@vers/idle-core';
import type { TraceContext } from '@vers/trace';
import type { Clock } from '@zgeoff/std';
import { ignoreRejection } from '@zgeoff/std';
import type { ActorOptions, ActorRefFromLogic, AnyActorLogic } from 'xstate';
import { createActor } from 'xstate';
import { createCheckpointSubmitter } from '../submission/create-checkpoint-submitter';
import { JournalWriteError } from '../submission/journal-write-error';
import type { Outbox } from '../submission/outbox';
import type { CheckpointJournal, GameAPI } from '../submission/types';
import { WorkerMessageType } from '../types';
import type { RewardSlotLedgerEntry } from '../types';
import { buildDebugEventFromMessage } from './build-debug-event-from-message';
import { BUNDLED_ENGINE_HASH } from './bundled-engine-hash';
import { createDebugRecorder } from './create-debug-recorder';
import { createWorkerRouter } from './create-worker-router';
import { deliverSuccessorStarts } from './deliver-successor-starts';
import { ingestAndBroadcastActivityStart } from './ingest-and-broadcast-activity-start';
import { registerSimulationListeners } from './register-simulation-listeners';
import { reportWorkerFault } from './report-worker-fault';
import { runSimulation } from './run-simulation';
import type { LatestRun, WorkerContext } from './types';
import { workerLifecycleMachine } from './worker-lifecycle-machine';
import type { WorkerMessage } from './worker-to-client-message-schema';

interface GameAPIHooks {
  readonly onExchangeFailed: (detail: string) => void;
  readonly onSessionSuperseded: () => void;
}

interface TabChannel {
  readonly broadcast: (message: WorkerMessage & { readonly workerID?: string }) => void;
}

interface CreatePlayClientOptions {
  readonly bundledEngineHash?: string;

  readonly clock: Clock;

  readonly createGameAPI: (hooks: GameAPIHooks) => GameAPI;

  readonly createID: () => string;

  readonly createTrace: () => TraceContext;

  readonly journal?: CheckpointJournal;

  // the tick's own clock: a browser passes one that never steps back
  readonly now?: () => number;

  // how long the device plays on without an answer from the server
  readonly offlineCapMs?: number;

  readonly outbox: Outbox;

  readonly tabs: TabChannel;

  readonly timestep?: number;
}

export interface PlayClient {
  readonly handleOffline: () => void;
  readonly handleOnline: () => void;
  readonly router: ReturnType<typeof createWorkerRouter>;
  readonly stop: () => void;
}

export function createPlayClient(options: CreatePlayClientOptions): PlayClient {
  const clock = options.clock;
  const outbox = options.outbox;
  const timestep = options.timestep ?? SIMULATION_TIMESTEP_MS;
  const now = options.now ?? clock.now;
  const offlineCapMs = options.offlineCapMs ?? OFFLINE_PROGRESS_CAP_MS;
  const debug = createDebugRecorder({ now: clock.now, workerID: options.createID() });
  let simulation: Simulation = createSimulation();
  let activity: ActivityData | null = null;
  let stopped = false;
  let tickingStopped = false;
  let lastFrameTime = now();
  let accumulator = 0;
  let simulationSpeed = 1;
  let resyncAvatarID: string | null = null;
  let failureAction: ActivityFailureAction = ActivityFailureAction.Abort;
  let failureActionDirty = false;
  let failureActionPushInFlight = false;

  const shutdownController = new AbortController();

  // Online until proven otherwise: a fresh worker's first ack must not read as a reconnect, or
  // every boot would fire a spurious recovery.
  let connectivityOnline = true;

  // every procedure call and the reconnect resync await this, so a relaunch while offline never
  // plans against the Abort default while the cached preference is still loading; a failed read
  // falls back to that default rather than stranding every awaiting caller
  const failureActionSeeded = (async () => {
    try {
      const cached = await outbox.readFailureActionCache();

      if (cached !== undefined) {
        failureAction = cached.failureAction;
        failureActionDirty = cached.dirty;

        // the idle simulation constructed at startup carries its own default until told
        // otherwise — an initialize answering before any run starts must see the seeded value
        // in its snapshot, not the default the simulation booted with
        simulation.setFailureAction(failureAction);
      }
    } catch (error) {
      reportWorkerFault('preference-seed', error);
    }
  })();

  // A fresh worker starts fully funded and drains toward the cap until its first acknowledged
  // submission; every ack re-anchors the budget at the cap.
  let lastAckAt = clock.now();
  let rewardSlotLedgerActivityID: null | string = null;
  let rewardSlotLedger: ReadonlyArray<RewardSlotLedgerEntry> = [];
  let latestRun: LatestRun | null = null;

  // per boot, never durable: a reload starts empty again, which is the state the guard exists for
  const reconstructedAvatarIDs = new Set<string>();
  const resyncSettledAvatarIDs = new Set<string>();

  const broadcast = (message: WorkerMessage) => {
    if (stopped) {
      return;
    }

    const event = buildDebugEventFromMessage(message);

    if (event !== null) {
      debug.recordEvent(event.type, event.detail);
    }

    // every worker on the origin shares the channel, so an outcome names the worker that sent it;
    // the stamp rides outside the message schema, which strips it, so the protocol stamp holds
    const sent =
      message.type === WorkerMessageType.ActivityEnded
        ? { ...message, workerID: debug.workerID }
        : message;

    options.tabs.broadcast(sent);
  };

  const updateConnectivity = (online: boolean) => {
    if (connectivityOnline !== online) {
      const detail = online ? 'online' : 'offline';

      debug.recordEvent('connectivity', detail);
    }

    connectivityOnline = online;
  };

  // these read the lifecycle actor and submitter before their declarations run, safe only because
  // nothing calls them until both are assigned
  const getLifecycle = (): ActorRefFromLogic<typeof workerLifecycleMachine> => lifecycleActor;
  const getSubmitter = (): ReturnType<typeof createCheckpointSubmitter> => submitter;

  const client = options.createGameAPI({
    onExchangeFailed: (detail) => {
      debug.recordEvent('rpc', detail);
    },
    onSessionSuperseded: () => {
      getLifecycle().send({ trigger: { kind: 'takeover' }, type: 'DISCARD' });
    },
  });

  const context: WorkerContext = {
    advanceStopScope: () => {
      getLifecycle().send({ type: 'ADVANCE_STOP_SCOPE' });
    },
    broadcast,
    collectResyncSettledAvatarIDs: () => [...resyncSettledAvatarIDs],
    getActivity: () => activity,
    getBundledEngineHash: () => options.bundledEngineHash ?? BUNDLED_ENGINE_HASH,
    getCancelSignal: () => getLifecycle().getSnapshot().context.cancelSignal,
    createID: options.createID,
    getClient: () => client,
    getClock: () => clock,
    getOutbox: () => outbox,
    getConnectivityOnline: () => connectivityOnline,
    getDebugRecorder: () => debug,
    getFailureAction: () => failureAction,
    getLatestRun: () => latestRun,
    getLifecycle,
    getRemainingBudgetMs: () => offlineCapMs - (clock.now() - lastAckAt),
    getResyncAvatarID: () => resyncAvatarID,
    getRewardSlotLedger: () => ({
      activityID: rewardSlotLedgerActivityID,
      entries: rewardSlotLedger,
    }),
    getSimulation: () => simulation,
    getSimulationSpeed: () => simulationSpeed,
    getStartToken: () => getLifecycle().getSnapshot().context.startToken,
    getStopSignal: () => getLifecycle().getSnapshot().context.stopController.signal,
    getSubmitter,
    getWriterDisplacedActivityID: () =>
      getLifecycle().getSnapshot().context.writerDisplacedActivityID,
    hasReconstructed: (avatarID) => reconstructedAvatarIDs.has(avatarID),
    isFailureActionDirty: () => failureActionDirty,
    isFailureActionPushInFlight: () => failureActionPushInFlight,
    recordRewardSlots: (activityID, entry) => {
      if (rewardSlotLedgerActivityID === activityID) {
        rewardSlotLedger = [...rewardSlotLedger, entry];

        return;
      }

      rewardSlotLedgerActivityID = activityID;
      rewardSlotLedger = [entry];
    },
    registerReconstruction: (avatarID) => {
      reconstructedAvatarIDs.add(avatarID);
    },
    registerResyncSettled: (avatarID) => {
      resyncSettledAvatarIDs.add(avatarID);
    },
    resetRewardSlotLedger: () => {
      rewardSlotLedgerActivityID = null;
      rewardSlotLedger = [];
    },
    setActivity: (newActivity) => {
      activity = newActivity;
    },
    setFailureAction: (action) => {
      failureAction = action;
    },
    setFailureActionDirty: (dirty) => {
      failureActionDirty = dirty;
    },
    setFailureActionPushInFlight: (inFlight) => {
      failureActionPushInFlight = inFlight;
    },
    setLastAckAt: (timestamp) => {
      lastAckAt = timestamp;
    },
    setLatestRun: (run) => {
      latestRun = run;
    },
    setResyncAvatarID: (avatarID) => {
      resyncAvatarID = avatarID;
    },
    setSimulation: (newSimulation) => {
      simulation = newSimulation;
    },
    setSimulationSpeed: (speed) => {
      simulationSpeed = speed;
    },
    setStartToken: (token) => {
      getLifecycle().send({ token, type: 'SET_START_TOKEN' });
    },
    setWriterDisplacedActivityID: (activityID) => {
      getLifecycle().send({ activityID, type: 'SET_WRITER_DISPLACED' });
    },
    stopTicking: () => {
      tickingStopped = true;
    },
    updateConnectivity,
    writeMintedActivityStart: outbox.writeMintedActivityStart,
  };

  const lifecycleActor = createActor(workerLifecycleMachine, {
    clock: buildActorClock(clock),
    input: { failureActionSeeded, runtime: context, shutdownSignal: shutdownController.signal },
  }).start();

  let lastRecordedPhase = lifecycleActor.getSnapshot().context.phase;

  lifecycleActor.subscribe((snapshot) => {
    if (snapshot.context.phase === lastRecordedPhase) {
      return;
    }

    lastRecordedPhase = snapshot.context.phase;

    debug.recordEvent('lifecycle', snapshot.context.phase);
  });

  // an unreadable journal reports once, at the journal boundary; the stream invalidation that
  // follows it broadcasts to the tabs and reports nothing more
  const unreadableJournalActivityIDs = new Set<string>();

  const submitter = createCheckpointSubmitter({
    actor: lifecycleActor.getSnapshot().context.submitterRef,
    client,
    outbox,
    timers: clock,

    // play still owed to the loop has not happened yet, so it is not part of what was played
    getPlayedAtMs: () => clock.now() - accumulator / simulationSpeed,
    createTrace: options.createTrace,
    ingestActivityStart: (activityID) => ingestAndBroadcastActivityStart(context, activityID),
    ...(options.journal === undefined ? {} : { journal: options.journal }),
    onAcked: (activityID, appendedHead) => {
      getLifecycle().send({ type: 'SUBMITTER_ACKED' });

      broadcast({
        activityID,
        receivedVersion: appendedHead,
        savedVersion: null,
        type: WorkerMessageType.SaveStatus,
      });
    },

    // run beside the flush that reported the end, never awaited by it: the successor's flush
    // waits on its own activity's queue, never on this one
    onActivityEnded: (activityID) => {
      const deliverStarts = async (): Promise<void> => {
        try {
          await deliverSuccessorStarts(context, activityID);
        } catch (error) {
          reportWorkerFault('checkpoint-flush', error);
        }
      };

      ignoreRejection(deliverStarts(), 'reportWorkerFault has the failure');
    },
    onCapped: () => {
      getLifecycle().send({ type: 'SUBMITTER_CAPPED' });
    },

    // Deferred to a lifecycle turn rather than acted on inline: the callback fires from inside a
    // flush at an arbitrary point, and clearing the simulation mid-install would race the
    // lifecycle flow that owns it.
    onEvicted: (activityID) => {
      getLifecycle().send({ activityID, type: 'SUBMITTER_EVICTED' });
    },
    onFlushSettled: (activityID, outcome) => {
      debug.recordFlush(activityID, outcome);
    },
    onHeld: () => {
      getLifecycle().send({ type: 'SUBMITTER_HELD' });
    },

    // reported here, at the durable boundary, so the tick loop that the throw stops reports nothing
    onJournalFailure: (failure) => {
      reportWorkerFault('journal-write', failure);

      broadcast({
        activityID: failure.activityID,
        kind: failure.kind,
        receivedVersion: failure.receivedVersion,
        type: WorkerMessageType.JournalFailure,
      });

      getLifecycle().send({ type: 'SUBMITTER_JOURNAL_FAILED' });
    },
    onJournalUnreadable: (activityID, receivedVersion, error) => {
      unreadableJournalActivityIDs.add(activityID);

      reportWorkerFault('journal-write', error);

      broadcast({
        activityID,
        kind: 'unreadable',
        receivedVersion,
        type: WorkerMessageType.JournalFailure,
      });

      getLifecycle().send({ type: 'SUBMITTER_JOURNAL_FAILED' });
    },
    onSaved: (activityID, version) => {
      broadcast({
        activityID,
        receivedVersion: null,
        savedVersion: version,
        type: WorkerMessageType.SaveStatus,
      });
    },

    // The submitter's backoff retries double as a reconnect probe: the first answer after an
    // outage — an ack or a stream-ending rejection, which may be the activity's last traffic —
    // flips the tracked state and recovers without waiting on any tab event.
    onServerContact: () => {
      getLifecycle().send({ type: 'SUBMITTER_SERVER_CONTACT' });
    },
    onFlushStalled: (activityID, reason, traceID) => {
      reportWorkerFault(
        'checkpoint-flush',
        new Error(`checkpoint flush stalled for activity ${activityID}: ${reason}`),
        { traceID },
      );
    },
    onRetryFailed: (activityID, error) => {
      reportWorkerFault(
        'checkpoint-flush',
        new Error(`checkpoint retry loop failed for activity ${activityID}`, { cause: error }),
      );
    },
    onInvalid: (activityID, reason, traceID) => {
      const tags = traceID === undefined ? undefined : { traceID };

      if (!unreadableJournalActivityIDs.delete(activityID)) {
        reportWorkerFault(
          'checkpoint-stream',
          new Error(`checkpoint stream rejected for activity ${activityID}: ${reason}`),
          tags,
        );
      }

      broadcast({ activityID, type: WorkerMessageType.CheckpointStreamInvalid });
    },
    signal: shutdownController.signal,
  });

  registerSimulationListeners(context, simulation);

  const router = createWorkerRouter(context, failureActionSeeded);

  // a fixed timestep keeps updates consistent: the worker isn't tied to UI updates and has no
  // requestAnimationFrame
  const runTickLoop = async () => {
    if (stopped || tickingStopped) {
      return;
    }

    const frameNow = now();
    const frameTime = frameNow - lastFrameTime;

    // the speed scales the wall clock the accumulator banks, never the fixed step each run
    // consumes, so a sped-up run walks the same step sequence a real-time run does
    accumulator += frameTime * simulationSpeed;

    while (accumulator >= timestep) {
      if (tickingStopped) {
        break;
      }

      accumulator -= timestep;

      await runSimulation(context, context.getSimulation(), timestep);
    }

    lastFrameTime = frameNow;

    await clock.sleep(1);

    scheduleTick();
  };

  // a crash still stops the loop — the fault is reported, and restarting a simulation that throws
  // deterministically would only flood the error backend with the same crash every tick
  const runTick = async (): Promise<void> => {
    try {
      await runTickLoop();
    } catch (error) {
      if (error instanceof JournalWriteError) {
        return;
      }

      reportWorkerFault('tick-loop', error);
    }
  };

  const scheduleTick = () => {
    ignoreRejection(runTick(), 'reportWorkerFault has the failure');
  };

  const stop = () => {
    stopped = true;

    // the lifecycle actor keeps running: a flow queued behind an in-flight one must still get its
    // turn and fail through its own entry check on the aborted cancel signal; stopping the actor
    // would strand that caller awaiting a deferred nothing settles
    shutdownController.abort();
  };

  scheduleTick();

  return {
    handleOffline: () => {
      getLifecycle().send({ type: 'OFFLINE' });
    },
    handleOnline: () => {
      getLifecycle().send({ type: 'ONLINE' });
    },
    router,
    stop,
  };
}

type XStateClock = NonNullable<ActorOptions<AnyActorLogic>['clock']>;

function buildActorClock(clock: Clock): XStateClock {
  return {
    clearTimeout: (cancel: () => void) => {
      cancel();
    },
    setTimeout: (fire: () => void, delayMs: number) => clock.schedule(fire, delayMs),
  };
}
