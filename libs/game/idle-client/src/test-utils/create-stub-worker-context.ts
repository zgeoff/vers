import { createORPCClient } from '@orpc/client';
import { createId } from '@paralleldrive/cuid2';
import type { ActivityData } from '@vers/contract-activity';
import { buildRPCLink } from '@vers/contract-base';
import type { Simulation } from '@vers/idle-core';
import { ActivityFailureAction, createSimulation } from '@vers/idle-core';
import { resolveServiceURL } from '@vers/mock-services';
import { systemClock } from '@zgeoff/std';
import type { ActorRefFromLogic } from 'xstate';
import { createActor } from 'xstate';
import { createActivityServiceClient } from '../submission/create-activity-service-client';
import type { CheckpointSubmitter } from '../submission/create-checkpoint-submitter';
import { createIndexedDBOutbox } from '../submission/create-indexeddb-outbox';
import type { ActivityServiceClient } from '../submission/types';
import { writeMintedActivityStart } from '../submission/write-minted-activity-start';
import type { RewardSlotLedgerEntry } from '../types';
import { createDebugRecorder } from '../worker/create-debug-recorder';
import type { LatestRun, WorkerContext } from '../worker/types';
import { workerLifecycleMachine } from '../worker/worker-lifecycle-machine';
import type { WorkerMessage } from '../worker/worker-to-client-message-schema';
import { createStubSubmitter } from './create-stub-submitter';

interface CreateStubWorkerContextOptions {
  // the app's proxy client, whose superseded-session marker queues the takeover discard, in place
  // of the direct client the stub otherwise builds
  readonly activityProxy?: boolean;

  readonly broadcast?: (message: WorkerMessage) => void;

  readonly bundledEngineHash?: string;

  readonly client?: ActivityServiceClient;
  readonly failureAction?: ActivityFailureAction;
  readonly remainingBudgetMs?: number;

  readonly shutdownController?: AbortController;

  readonly submitter?: Readonly<CheckpointSubmitter>;

  readonly writeMintedActivityStart?: (row: Readonly<ActivityData>) => Promise<void>;
}

export interface StubWorkerContext extends WorkerContext {
  readonly getBroadcasts: () => ReadonlyArray<WorkerMessage>;
  readonly isTickingStopped: () => boolean;
}

export function createStubWorkerContext(
  options: Readonly<CreateStubWorkerContextOptions> = {},
): StubWorkerContext {
  const submitter: CheckpointSubmitter = options.submitter ?? createStubSubmitter();
  let simulation: Simulation = createSimulation();
  let simulationSpeed = 1;
  let activity: ActivityData | null = null;
  let resyncAvatarID: string | null = null;
  let rewardSlotLedgerActivityID: null | string = null;
  let rewardSlotLedger: ReadonlyArray<RewardSlotLedgerEntry> = [];
  let latestRun: LatestRun | null = null;
  let failureAction: ActivityFailureAction = options.failureAction ?? ActivityFailureAction.Abort;
  let failureActionDirty = false;
  let failureActionPushInFlight = false;
  const shutdownController = options.shutdownController ?? new AbortController();
  let connectivityOnline = true;
  const broadcasts: Array<WorkerMessage> = [];
  const outbox = createIndexedDBOutbox();
  const debugRecorder = createDebugRecorder();
  let tickingStopped = false;

  const reconstructedAvatarIDs = new Set<string>();
  const resyncSettledAvatarIDs = new Set<string>();

  // the closure reads the lifecycle actor before it is assigned, which is safe only because
  // nothing calls it until the actor exists
  const getLifecycle = (): ActorRefFromLogic<typeof workerLifecycleMachine> => lifecycleActor;
  const client = options.client ?? createStubClient(options.activityProxy === true, getLifecycle);

  const context: StubWorkerContext = {
    advanceStopScope: () => {
      getLifecycle().send({ type: 'ADVANCE_STOP_SCOPE' });
    },
    broadcast: (message) => {
      broadcasts.push(message);
      options.broadcast?.(message);
    },
    collectResyncSettledAvatarIDs: () => [...resyncSettledAvatarIDs],
    getActivity: () => activity,
    getBroadcasts: () => broadcasts,
    getBundledEngineHash: () => options.bundledEngineHash,
    getCancelSignal: () => getLifecycle().getSnapshot().context.cancelSignal,
    createID: createId,
    getClient: () => client,
    getClock: () => systemClock,
    getOutbox: () => outbox,
    getConnectivityOnline: () => connectivityOnline,
    getDebugRecorder: () => debugRecorder,
    getFailureAction: () => failureAction,
    getLatestRun: () => latestRun,
    getLifecycle,
    getRemainingBudgetMs: () => options.remainingBudgetMs ?? Number.MAX_SAFE_INTEGER,
    getResyncAvatarID: () => resyncAvatarID,
    getRewardSlotLedger: () => ({
      activityID: rewardSlotLedgerActivityID,
      entries: rewardSlotLedger,
    }),
    getSimulation: () => simulation,
    getSimulationSpeed: () => simulationSpeed,
    getStartToken: () => getLifecycle().getSnapshot().context.startToken,
    getStopSignal: () => getLifecycle().getSnapshot().context.stopController.signal,
    getSubmitter: () => submitter,
    getWriterDisplacedActivityID: () =>
      getLifecycle().getSnapshot().context.writerDisplacedActivityID,
    hasReconstructed: (avatarID) => reconstructedAvatarIDs.has(avatarID),
    isFailureActionDirty: () => failureActionDirty,
    isFailureActionPushInFlight: () => failureActionPushInFlight,
    isTickingStopped: () => tickingStopped,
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

    // the test sets the stub's budget directly, so there is no anchor timestamp for an ack to move
    setLastAckAt: () => {},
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
    updateConnectivity: (online) => {
      connectivityOnline = online;
    },
    writeMintedActivityStart: options.writeMintedActivityStart ?? writeMintedActivityStart,
  };

  const lifecycleActor = createActor(workerLifecycleMachine, {
    input: {
      failureActionSeeded: Promise.resolve(),
      runtime: context,
      shutdownSignal: shutdownController.signal,
    },
  }).start();

  return context;
}

function createStubClient(
  activityProxy: boolean,
  getLifecycle: () => ActorRefFromLogic<typeof workerLifecycleMachine>,
): ActivityServiceClient {
  if (!activityProxy) {
    return createORPCClient(
      buildRPCLink({ fetch, origin: resolveServiceURL('activity'), url: '/rpc' }),
    );
  }

  return createActivityServiceClient({
    onExchangeFailed: () => {},
    onSessionSuperseded: () => {
      getLifecycle().send({ trigger: { kind: 'takeover' }, type: 'DISCARD' });
    },
  });
}
