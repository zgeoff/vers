import { LAST_PLAYED_KEY, PENDING_STOP_INTENT_KEY, PREFERENCES_STORE_NAME } from './constants';
import { parsePendingStopIntents } from './parse-pending-stop-intents';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';
import type { PendingStopIntent } from './types';

export async function writePendingStopIntent(intent: Readonly<PendingStopIntent>): Promise<void> {
  const db = await resolveCheckpointQueueDB();

  const transaction = db.transaction(PREFERENCES_STORE_NAME, 'readwrite');

  const record = await transaction.store.get(PENDING_STOP_INTENT_KEY);
  const lastPlayed = await transaction.store.get(LAST_PLAYED_KEY);

  const held = parsePendingStopIntents(record);

  if (!held.some((stop) => stop.activityID === intent.activityID)) {
    await transaction.store.put({ stops: [...held, intent] }, PENDING_STOP_INTENT_KEY);
  }

  // the player ended this fight, so no reopen may start the one after it
  if (
    lastPlayed !== undefined &&
    'playedAtMs' in lastPlayed &&
    lastPlayed.activityID === intent.activityID
  ) {
    await transaction.store.delete(LAST_PLAYED_KEY);
  }

  await transaction.done;
}
