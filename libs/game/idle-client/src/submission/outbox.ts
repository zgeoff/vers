import type { ActivityData, CheckpointBatchEntry, ContentDocument } from '@vers/contract-activity';
import type {
  CachedNodeSeed,
  FailureActionPreference,
  LastPlayedPreference,
  LastStartedActivityPreference,
  NodeAnchorAdvance,
  NodeSeedAnchor,
  PendingStopIntent,
  QueuedCheckpoint,
  RevealedNodeSeed,
  StartStampsPreference,
} from './types';

export interface Outbox {
  readonly readActivityStart: (activityID: string) => Promise<ActivityData | undefined>;
  readonly readAllActivityStarts: () => Promise<ReadonlyArray<ActivityData>>;
  readonly readAllQueuedCheckpoints: () => Promise<Array<QueuedCheckpoint>>;
  readonly readCachedContentDocument: (
    contentVersion: string,
  ) => Promise<ContentDocument | undefined>;
  readonly readFailureActionCache: () => Promise<FailureActionPreference | undefined>;
  readonly readLastPlayed: () => Promise<LastPlayedPreference | undefined>;
  readonly readLastStartedActivity: (
    avatarID: string,
  ) => Promise<LastStartedActivityPreference | undefined>;
  readonly readNextPredecessorID: (avatarID: string) => Promise<null | string>;
  readonly readNodeSeed: (avatarID: string, nodeID: string) => Promise<CachedNodeSeed | undefined>;
  readonly readPendingStopIntents: () => Promise<ReadonlyArray<PendingStopIntent>>;
  readonly readQueuedCheckpoints: (
    activityID: string,
    limit?: number,
  ) => Promise<Array<QueuedCheckpoint>>;
  readonly readStartStamps: () => Promise<StartStampsPreference | undefined>;
  readonly removeActivityStart: (activityID: string) => Promise<void>;
  readonly removeAvatarOfflineWork: (avatarIDs: ReadonlyArray<string>) => Promise<void>;
  readonly removeConfirmedCheckpoints: (activityID: string, appendedHead: number) => Promise<void>;
  readonly removeLastPlayed: (activityID: string) => Promise<void>;
  readonly removeLastStartedActivity: (avatarID: string) => Promise<void>;
  readonly removeMintedActivityStart: (row: Readonly<ActivityData>) => Promise<void>;
  readonly removeOfflineWork: () => Promise<void>;
  readonly removePendingStopIntent: (activityID: string) => Promise<void>;
  readonly removeQueuedCheckpoints: (activityID: string) => Promise<void>;
  readonly sweepStaleCheckpoints: (
    keepActivityIDs: ReadonlyArray<string>,
  ) => Promise<Array<string>>;
  readonly writeContentDocumentCache: (document: Readonly<ContentDocument>) => Promise<void>;
  readonly writeFailureActionCache: (
    preference: Readonly<FailureActionPreference>,
  ) => Promise<void>;
  readonly writeLastStartedActivity: (
    preference: Readonly<LastStartedActivityPreference>,
  ) => Promise<void>;
  readonly writeMintedActivityStart: (row: Readonly<ActivityData>) => Promise<void>;
  readonly writeNodeAnchor: (
    avatarID: string,
    nodeID: string,
    anchor: Readonly<NodeSeedAnchor>,
  ) => Promise<void>;
  readonly writeNodeSeeds: (
    avatarID: string,
    seeds: ReadonlyArray<RevealedNodeSeed>,
  ) => Promise<void>;
  readonly writePendingStopIntent: (intent: Readonly<PendingStopIntent>) => Promise<void>;
  readonly writeQueuedCheckpoint: (
    activityID: string,
    entry: Readonly<CheckpointBatchEntry>,
    advance?: Readonly<NodeAnchorAdvance>,
    playedAtMs?: number,
  ) => Promise<void>;
  readonly writeRewoundNodeAnchor: (
    avatarID: string,
    nodeID: string,
    anchor: Readonly<NodeSeedAnchor>,
  ) => Promise<void>;
  readonly writeServerNodeAnchor: (
    avatarID: string,
    nodeID: string,
    anchor: Readonly<NodeSeedAnchor>,
  ) => Promise<void>;
  readonly writeStartStamps: (stamps: Readonly<StartStampsPreference>) => Promise<void>;
}
