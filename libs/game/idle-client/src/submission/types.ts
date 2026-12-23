import type { RouterContractClient } from '@orpc/contract';
import type {
  ActivityData,
  CheckpointBatchEntry,
  ContentDocument,
  EncounterNode,
  NodeSeed,
  activityContract,
} from '@vers/contract-activity';
import type { ActivityCheckpointType, ActivityFailureAction } from '@vers/idle-core';
import type { DBSchema } from 'idb';
import type { Outbox } from './outbox';

export interface QueuedCheckpoint extends CheckpointBatchEntry {
  readonly activityID: string;
}

export interface FailureActionPreference {
  readonly avatarID: string;
  readonly dirty: boolean;
  readonly failureAction: ActivityFailureAction;
}

export interface PendingStopIntent {
  readonly activityID: string;
  readonly avatarID: string;
}

interface PendingStopIntentsPreference {
  readonly stops: ReadonlyArray<PendingStopIntent>;
}

export interface LastStartedActivityPreference {
  readonly avatarID: string;
  readonly lastActivityID: string;
}

// the newest play this device holds a record of, which outlives its delivery
export interface LastPlayedPreference {
  readonly activityID: string;

  // how the fight ended, while no start and no decision to stop has followed it
  readonly endedAs?: ActivityCheckpointType.Completed | ActivityCheckpointType.Failed;
  readonly playedAtMs: number;
  readonly version: number;
}

export interface NodeSeedAnchor {
  readonly chainIndex: number;
  readonly nextSeed: string;
}

export interface NodeAnchorAdvance {
  readonly anchor: NodeSeedAnchor;
  readonly avatarID: string;
  readonly nodeID: string;
}

export interface RevealedNodeSeed {
  readonly contentVersion: string;
  readonly encounterNode: EncounterNode;
  readonly genesisSeed: string;
  readonly anchor: NodeSeedAnchor;
  readonly nodeID: string;
}

export interface StartStampsPreference {
  readonly keyVersion: number;
  readonly secretRef: string;
  readonly secretVersion: number;
}

export type { NodeSeed } from '@vers/contract-activity';

export type CachedNodeSeed = Omit<NodeSeed, 'avatarID' | 'nodeID'>;

export type PreferenceRecord =
  | FailureActionPreference
  | LastPlayedPreference
  | LastStartedActivityPreference
  | PendingStopIntent
  | PendingStopIntentsPreference
  | StartStampsPreference;

export interface CheckpointQueueSchema extends DBSchema {
  'content-documents': {
    key: string;
    value: ContentDocument;
  };
  'node-seeds': {
    key: [string, string];
    value: NodeSeed;
  };
  'pending-checkpoints': {
    key: [string, number];
    value: QueuedCheckpoint;
  };
  'pending-activity-starts': {
    key: string;
    value: ActivityData;
  };

  'pending-roots': {
    key: string;
    value: ActivityData;
  };
  preferences: {
    key: string;
    value: PreferenceRecord;
  };
}

export interface ActivityCallContext {
  readonly traceparent?: string;
}

export type ActivityServiceClient = RouterContractClient<
  typeof activityContract,
  ActivityCallContext
>;

export type GameAPI = Pick<
  ActivityServiceClient,
  | 'advanceActivity'
  | 'getContentDocument'
  | 'getLatestActivityProgress'
  | 'resumeActivity'
  | 'stopActivity'
  | 'trackActivityProgress'
  | 'updateFailureAction'
>;

export interface RetryTimings {
  readonly maxTimeout: number;
  readonly minTimeout: number;
}

export interface SubmitterActivityState {
  readonly activityID: string;
  readonly expectedHead: number;
  readonly latestQueuedVersion: null | number;
  readonly retryAttempt: number;
  readonly retryDelayMs: null | number;
  readonly state: string;
}

export interface ActivitySubmissionContext {
  readonly activityID: string;
  readonly appendedHead: number;
  readonly avatarID?: string;
  readonly lastHash: string;
  readonly previousNextSeed?: string;
  readonly scopeID?: string;
  readonly startChainIndex: number;
}

// the journal calls the outbox depends on, injectable so a test can make the browser's storage
// refuse a write or a read, which fake-indexeddb never does on its own
export type CheckpointJournal = Pick<
  Outbox,
  'readQueuedCheckpoints' | 'writeNodeAnchor' | 'writeQueuedCheckpoint'
>;
