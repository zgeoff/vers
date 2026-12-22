import type { SupportedMessagePort } from '@orpc/client/message-port';
import { RPCHandler } from '@orpc/server/message-port';
import type { ActivityData } from '@vers/contract-activity';
import { OFFLINE_PROGRESS_CAP_MS } from '@vers/contract-activity';
import type { Simulation } from '@vers/idle-core';
import { ActivityFailureAction, SIMULATION_TIMESTEP_MS, createSimulation } from '@vers/idle-core';
import { ignoreRejection } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import type { ActorRefFromLogic } from 'xstate';
import { createActor } from 'xstate';
import { createActivityServiceClient } from '../submission/create-activity-service-client';
import { createCheckpointSubmitter } from '../submission/create-checkpoint-submitter';
import { JournalWriteError } from '../submission/journal-write-error';
import { readFailureActionCache } from '../submission/read-failure-action-cache';
import type { ActivityServiceClient, CheckpointJournal } from '../submission/types';
import { writeMintedActivityStart } from '../submission/write-minted-activity-start';
import { WORKER_TO_CLIENT_CHANNEL } from '../transport/constants';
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
import type { LatestRun, WorkerCallContext, WorkerContext } from './types';
import { workerLifecycleMachine } from './worker-lifecycle-machine';
import type { WorkerMessage } from './worker-to-client-message-schema';

export interface WorkerRuntime {
  readonly handleConnect: (event: MessageEvent) => void;
  readonly stop: () => void;

  readonly upgrade: (port: SupportedMessagePort, callContext: WorkerCallContext) => void;

  // a readonly member rather than `extends Disposable`: the built-in interface declares a mutable
  // method, which fails the readonly-parameter lint on every parameter typed with this interface
  readonly [Symbol.dispose]: () => void;
}

interface CreateWorkerRuntimeOptions {
  readonly bundledEngineHash?: string;

  readonly client?: ActivityServiceClient;

  readonly journal?: CheckpointJournal;

  readonly now?: () => number;

  readonly timestep?: number;
}

export function createWorkerRuntime(options: CreateWorkerRuntimeOptions = {}): WorkerRuntime {
  const timestep = options.timestep ?? SIMULATION_TIMESTEP_MS;
  const now = options.now ?? (() => performance.now());

  const broadcastChannel = new BroadcastChannel(WORKER_TO_CLIENT_CHANNEL);

  const debug = createDebugRecorder();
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
      const cached = await readFailureActionCache();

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
  let lastAckAt = Date.now();
  let rewardSlotLedgerActivityID: null | string = null;
  let rewardSlotLedger: ReadonlyArray<RewardSlotLedgerEntry> = [];
  let latestRun: LatestRun | null = null;

  // per boot, never durable: a reload starts empty again, which is the state the guard exists for
  const reconstructedAvatarIDs = new Set<string>();
  const resyncSettledAvatarIDs = new Set<string>();

  const broadcast = (message: WorkerMessage) => {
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

    broadcastChannel.postMessage(sent);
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

  const client =
    options.client ??
    createActivityServiceClient({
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
    getClient: () => client,
    getConnectivityOnline: () => connectivityOnline,
    getDebugRecorder: () => debug,
    getFailureAction: () => failureAction,
    getLatestRun: () => latestRun,
    getLifecycle,
    getRemainingBudgetMs: () => OFFLINE_PROGRESS_CAP_MS - (Date.now() - lastAckAt),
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
    writeMintedActivityStart,
  };

  const lifecycleActor = createActor(workerLifecycleMachine, {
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

  const handler = new RPCHandler(router);

  const upgrade = (port: SupportedMessagePort, callContext: WorkerCallContext) => {
    handler.upgrade(port, { context: callContext });
  };

  const handleConnect = (event: MessageEvent) => {
    const [port] = event.ports;

    invariant(port, 'port is required');

    // oRPC's message-port adapters use addEventListener only and never call start() themselves —
    // a MessagePort driven that way stays paused until start() runs, so every call would hang
    port.start();

    upgrade(port, {
      close: () => {
        port.close();
      },
    });
  };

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

    await wait(1);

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

  // The platform's own reconnect trigger where online events reach workers; Chromium never
  // delivers them here, so tabs relay theirs as messages into the same recovery.
  const handleOnline = () => {
    getLifecycle().send({ type: 'ONLINE' });
  };

  const handleOffline = () => {
    getLifecycle().send({ type: 'OFFLINE' });
  };

  globalThis.addEventListener('online', handleOnline);
  globalThis.addEventListener('offline', handleOffline);

  const stop = () => {
    stopped = true;

    // the lifecycle actor keeps running: a flow queued behind an in-flight one must still get its
    // turn and fail through its own entry check on the aborted cancel signal; stopping the actor
    // would strand that caller awaiting a deferred nothing settles
    shutdownController.abort();
    globalThis.removeEventListener('online', handleOnline);
    globalThis.removeEventListener('offline', handleOffline);
    broadcastChannel.close();
  };

  scheduleTick();

  return { [Symbol.dispose]: stop, handleConnect, stop, upgrade };
}

function wait(durationMs: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, durationMs);
  });
}
