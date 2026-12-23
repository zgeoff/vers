import type { ActivityData, ContentDocument } from '@vers/contract-activity';
import { buildLastPlayed } from '../submission/build-last-played';
import { collectOwnedActivityIDs } from '../submission/collect-owned-activity-ids';
import type { Outbox } from '../submission/outbox';
import { pickChainTipID } from '../submission/pick-chain-tip-id';
import type {
  FailureActionPreference,
  LastPlayedPreference,
  LastStartedActivityPreference,
  NodeSeed,
  NodeSeedAnchor,
  PendingStopIntent,
  QueuedCheckpoint,
  StartStampsPreference,
} from '../submission/types';

export function createMemoryOutbox(): Outbox {
  const documents = new Map<string, ContentDocument>();
  const starts = new Map<string, ActivityData>();
  const lastStarted = new Map<string, LastStartedActivityPreference>();
  const nodes = new Map<string, NodeSeed>();

  let checkpoints: ReadonlyArray<QueuedCheckpoint> = [];
  let failureAction: FailureActionPreference | undefined;
  let lastPlayed: LastPlayedPreference | undefined;
  let stopIntents: ReadonlyArray<PendingStopIntent> = [];
  let stamps: StartStampsPreference | undefined;

  const setAnchor = (
    avatarID: string,
    nodeID: string,
    anchor: Readonly<NodeSeedAnchor>,
    accepts: (existing: NodeSeedAnchor) => boolean,
  ) => {
    const existing = nodes.get(buildNodeKey(avatarID, nodeID));

    if (existing !== undefined && accepts(existing.anchor)) {
      nodes.set(buildNodeKey(avatarID, nodeID), { ...existing, anchor });
    }
  };

  return {
    readActivityStart: (activityID) => Promise.resolve(starts.get(activityID)),

    // key order, as an object store returns it
    readAllActivityStarts: () =>
      Promise.resolve(
        [...starts.values()].toSorted((left, right) => compareKeys(left.id, right.id)),
      ),
    readAllQueuedCheckpoints: () => Promise.resolve([...checkpoints]),
    readCachedContentDocument: (contentVersion) => Promise.resolve(documents.get(contentVersion)),
    readFailureActionCache: () => Promise.resolve(failureAction),
    readLastPlayed: () => Promise.resolve(lastPlayed),
    readLastStartedActivity: (avatarID) => Promise.resolve(lastStarted.get(avatarID)),
    readNextPredecessorID: (avatarID) =>
      Promise.resolve(
        pickChainTipID(
          [...starts.values()].filter((row) => row.avatarID === avatarID),
          lastStarted.get(avatarID)?.lastActivityID ?? null,
        ),
      ),
    readNodeSeed: (avatarID, nodeID) => Promise.resolve(nodes.get(buildNodeKey(avatarID, nodeID))),
    readPendingStopIntents: () => Promise.resolve(stopIntents),
    readQueuedCheckpoints: (activityID, limit) =>
      Promise.resolve(checkpoints.filter((row) => row.activityID === activityID).slice(0, limit)),
    readStartStamps: () => Promise.resolve(stamps),
    removeActivityStart: (activityID) => {
      starts.delete(activityID);

      return Promise.resolve();
    },
    removeAvatarOfflineWork: (avatarIDs) => {
      const owned = collectOwnedActivityIDs({
        avatarIDs,
        checkpoints,
        starts: [...starts.values()],
      });

      checkpoints = checkpoints.filter((row) => !owned.has(row.activityID));

      for (const activityID of owned) {
        starts.delete(activityID);
      }

      for (const avatarID of avatarIDs) {
        lastStarted.delete(avatarID);
      }

      for (const [key, node] of nodes) {
        if (avatarIDs.includes(node.avatarID)) {
          nodes.delete(key);
        }
      }

      if (failureAction !== undefined && avatarIDs.includes(failureAction.avatarID)) {
        failureAction = undefined;
      }

      stopIntents = stopIntents.filter((stop) => !avatarIDs.includes(stop.avatarID));

      return Promise.resolve();
    },
    removeConfirmedCheckpoints: (activityID, appendedHead) => {
      if (appendedHead === 0) {
        return Promise.resolve();
      }

      starts.delete(activityID);

      checkpoints = checkpoints.filter(
        (row) => row.activityID !== activityID || row.version > appendedHead,
      );

      return Promise.resolve();
    },
    removeLastPlayed: (activityID) => {
      if (lastPlayed?.activityID === activityID) {
        lastPlayed = undefined;
      }

      return Promise.resolve();
    },
    removeLastStartedActivity: (avatarID) => {
      lastStarted.delete(avatarID);

      return Promise.resolve();
    },
    removeMintedActivityStart: (row) => {
      starts.delete(row.id);

      for (const start of starts.values()) {
        if (start.predecessorActivityID === row.id) {
          starts.set(start.id, { ...start, predecessorActivityID: row.predecessorActivityID });
        }
      }

      if (lastStarted.get(row.avatarID)?.lastActivityID !== row.id) {
        return Promise.resolve();
      }

      if (row.predecessorActivityID === null) {
        lastStarted.delete(row.avatarID);
      } else {
        lastStarted.set(row.avatarID, {
          avatarID: row.avatarID,
          lastActivityID: row.predecessorActivityID,
        });
      }

      return Promise.resolve();
    },
    removeOfflineWork: () => {
      checkpoints = [];

      starts.clear();
      lastStarted.clear();
      nodes.clear();

      failureAction = undefined;
      lastPlayed = undefined;
      stopIntents = [];
      stamps = undefined;

      return Promise.resolve();
    },
    removePendingStopIntent: (activityID) => {
      stopIntents = stopIntents.filter((stop) => stop.activityID !== activityID);

      return Promise.resolve();
    },
    removeQueuedCheckpoints: (activityID) => {
      checkpoints = checkpoints.filter((row) => row.activityID !== activityID);

      return Promise.resolve();
    },
    sweepStaleCheckpoints: (keepActivityIDs) => {
      const stale = new Set(
        checkpoints.map((row) => row.activityID).filter((id) => !keepActivityIDs.includes(id)),
      );

      checkpoints = checkpoints.filter((row) => !stale.has(row.activityID));

      return Promise.resolve([...stale]);
    },
    writeContentDocumentCache: (document) => {
      documents.set(document.contentVersion, document);

      return Promise.resolve();
    },
    writeFailureActionCache: (preference) => {
      failureAction = preference;

      return Promise.resolve();
    },
    writeLastStartedActivity: (preference) => {
      lastStarted.set(preference.avatarID, preference);

      return Promise.resolve();
    },
    writeMintedActivityStart: (row) => {
      starts.set(row.id, row);
      lastStarted.set(row.avatarID, { avatarID: row.avatarID, lastActivityID: row.id });

      lastPlayed = { activityID: row.id, playedAtMs: row.createdAt.getTime(), version: 0 };

      return Promise.resolve();
    },
    writeNodeAnchor: (avatarID, nodeID, anchor) => {
      setAnchor(avatarID, nodeID, anchor, (existing) => existing.chainIndex <= anchor.chainIndex);

      return Promise.resolve();
    },
    writeNodeSeeds: (avatarID, seeds) => {
      for (const seed of seeds) {
        const existing = nodes.get(buildNodeKey(avatarID, seed.nodeID));

        const anchor =
          existing !== undefined &&
          existing.genesisSeed === seed.genesisSeed &&
          existing.anchor.chainIndex > seed.anchor.chainIndex
            ? existing.anchor
            : seed.anchor;

        nodes.set(buildNodeKey(avatarID, seed.nodeID), { ...seed, anchor, avatarID });
      }

      return Promise.resolve();
    },
    writePendingStopIntent: (intent) => {
      if (lastPlayed?.activityID === intent.activityID) {
        lastPlayed = undefined;
      }

      if (!stopIntents.some((stop) => stop.activityID === intent.activityID)) {
        stopIntents = [...stopIntents, intent];
      }

      return Promise.resolve();
    },
    writeQueuedCheckpoint: (activityID, entry, advance, playedAtMs) => {
      const others = checkpoints.filter(
        (row) => row.activityID !== activityID || row.version !== entry.version,
      );

      // key order, as an object store returns it
      checkpoints = [...others, { ...entry, activityID }].toSorted((left, right) =>
        left.activityID === right.activityID
          ? left.version - right.version
          : compareKeys(left.activityID, right.activityID),
      );

      if (playedAtMs !== undefined) {
        lastPlayed = buildLastPlayed(activityID, entry, playedAtMs);
      }

      if (advance !== undefined) {
        setAnchor(
          advance.avatarID,
          advance.nodeID,
          advance.anchor,
          (existing) => existing.chainIndex <= advance.anchor.chainIndex,
        );
      }

      return Promise.resolve();
    },
    writeRewoundNodeAnchor: (avatarID, nodeID, anchor) => {
      setAnchor(avatarID, nodeID, anchor, (existing) => existing.chainIndex > anchor.chainIndex);

      return Promise.resolve();
    },
    writeServerNodeAnchor: (avatarID, nodeID, anchor) => {
      setAnchor(avatarID, nodeID, anchor, () => true);

      return Promise.resolve();
    },
    writeStartStamps: (incoming) => {
      const isOlder =
        stamps !== undefined &&
        (incoming.keyVersion < stamps.keyVersion ||
          (incoming.keyVersion === stamps.keyVersion &&
            incoming.secretVersion < stamps.secretVersion));

      if (!isOlder) {
        stamps = incoming;
      }

      return Promise.resolve();
    },
  };
}

function buildNodeKey(avatarID: string, nodeID: string): string {
  return `${avatarID}/${nodeID}`;
}

function compareKeys(left: string, right: string): number {
  return left < right ? -1 : 1;
}
