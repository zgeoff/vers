import { readCachedContentDocument } from '../content/read-cached-content-document';
import { writeContentDocumentCache } from '../content/write-content-document-cache';
import type { Outbox } from './outbox';
import { readActivityStart } from './read-activity-start';
import { readAllActivityStarts } from './read-all-activity-starts';
import { readAllQueuedCheckpoints } from './read-all-queued-checkpoints';
import { readFailureActionCache } from './read-failure-action-cache';
import { readLastPlayed } from './read-last-played';
import { readLastStartedActivity } from './read-last-started-activity';
import { readNextPredecessorID } from './read-next-predecessor-id';
import { readNodeSeed } from './read-node-seed';
import { readPendingStopIntents } from './read-pending-stop-intents';
import { readQueuedCheckpoints } from './read-queued-checkpoints';
import { readStartStamps } from './read-start-stamps';
import { removeActivityStart } from './remove-activity-start';
import { removeAvatarOfflineWork } from './remove-avatar-offline-work';
import { removeConfirmedCheckpoints } from './remove-confirmed-checkpoints';
import { removeLastPlayed } from './remove-last-played';
import { removeLastStartedActivity } from './remove-last-started-activity';
import { removeMintedActivityStart } from './remove-minted-activity-start';
import { removeOfflineWork } from './remove-offline-work';
import { removePendingStopIntent } from './remove-pending-stop-intent';
import { removeQueuedCheckpoints } from './remove-queued-checkpoints';
import { sweepStaleCheckpoints } from './sweep-stale-checkpoints';
import { writeFailureActionCache } from './write-failure-action-cache';
import { writeLastStartedActivity } from './write-last-started-activity';
import { writeMintedActivityStart } from './write-minted-activity-start';
import { writeNodeAnchor } from './write-node-anchor';
import { writeNodeSeeds } from './write-node-seeds';
import { writePendingStopIntent } from './write-pending-stop-intent';
import { writeQueuedCheckpoint } from './write-queued-checkpoint';
import { writeRewoundNodeAnchor } from './write-rewound-node-anchor';
import { writeServerNodeAnchor } from './write-server-node-anchor';
import { writeStartStamps } from './write-start-stamps';

export function createIndexedDBOutbox(): Outbox {
  return {
    readActivityStart,
    readAllActivityStarts,
    readAllQueuedCheckpoints,
    readCachedContentDocument,
    readFailureActionCache,
    readLastPlayed,
    readLastStartedActivity,
    readNextPredecessorID,
    readNodeSeed,
    readPendingStopIntents,
    readQueuedCheckpoints,
    readStartStamps,
    removeActivityStart,
    removeAvatarOfflineWork,
    removeConfirmedCheckpoints,
    removeLastPlayed,
    removeLastStartedActivity,
    removeMintedActivityStart,
    removeOfflineWork,
    removePendingStopIntent,
    removeQueuedCheckpoints,
    sweepStaleCheckpoints,
    writeContentDocumentCache,
    writeFailureActionCache,
    writeLastStartedActivity,
    writeMintedActivityStart,
    writeNodeAnchor,
    writeNodeSeeds,
    writePendingStopIntent,
    writeQueuedCheckpoint,
    writeRewoundNodeAnchor,
    writeServerNodeAnchor,
    writeStartStamps,
  };
}
