import { buildKeyPrefixRange } from './build-key-prefix-range';
import { collectOwnedActivityIDs } from './collect-owned-activity-ids';
import {
  CHECKPOINT_QUEUE_STORE_NAME,
  FAILURE_ACTION_PREFERENCE_KEY,
  LAST_STARTED_ACTIVITY_KEY,
  NODE_SEEDS_STORE_NAME,
  PENDING_ACTIVITY_STARTS_STORE_NAME,
  PENDING_STOP_INTENT_KEY,
  PREFERENCES_STORE_NAME,
} from './constants';
import { parsePendingStopIntents } from './parse-pending-stop-intents';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';

export async function removeAvatarOfflineWork(avatarIDs: ReadonlyArray<string>): Promise<void> {
  const db = await resolveCheckpointQueueDB();

  const transaction = db.transaction(
    [
      CHECKPOINT_QUEUE_STORE_NAME,
      NODE_SEEDS_STORE_NAME,
      PENDING_ACTIVITY_STARTS_STORE_NAME,
      PREFERENCES_STORE_NAME,
    ],
    'readwrite',
  );

  const checkpointStore = transaction.objectStore(CHECKPOINT_QUEUE_STORE_NAME);
  const startStore = transaction.objectStore(PENDING_ACTIVITY_STARTS_STORE_NAME);
  const preferenceStore = transaction.objectStore(PREFERENCES_STORE_NAME);
  const nodeSeedStore = transaction.objectStore(NODE_SEEDS_STORE_NAME);

  const [starts, checkpoints] = await Promise.all([startStore.getAll(), checkpointStore.getAll()]);

  const owned = [...collectOwnedActivityIDs({ avatarIDs, checkpoints, starts })];

  const ownedAvatarIDs = new Set(avatarIDs);

  const removeAvatarPreference = async (key: string): Promise<void> => {
    const record = await preferenceStore.get(key);

    if (record !== undefined && 'avatarID' in record && ownedAvatarIDs.has(record.avatarID)) {
      await preferenceStore.delete(key);
    }
  };

  const removeAvatarStops = async (): Promise<void> => {
    const record = await preferenceStore.get(PENDING_STOP_INTENT_KEY);

    const stops = parsePendingStopIntents(record).filter(
      (stop) => !ownedAvatarIDs.has(stop.avatarID),
    );

    await preferenceStore.put({ stops }, PENDING_STOP_INTENT_KEY);
  };

  await Promise.all([
    ...owned.map((activityID) => startStore.delete(activityID)),
    ...owned.map((activityID) => checkpointStore.delete(buildKeyPrefixRange(activityID))),
    ...avatarIDs.map((avatarID) =>
      preferenceStore.delete(`${LAST_STARTED_ACTIVITY_KEY}:${avatarID}`),
    ),
    ...avatarIDs.map((avatarID) => nodeSeedStore.delete(buildKeyPrefixRange(avatarID))),
    removeAvatarPreference(FAILURE_ACTION_PREFERENCE_KEY),
    removeAvatarStops(),
    transaction.done,
  ]);
}
