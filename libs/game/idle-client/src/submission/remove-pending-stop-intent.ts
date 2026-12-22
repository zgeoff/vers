import { PENDING_STOP_INTENT_KEY, PREFERENCES_STORE_NAME } from './constants';
import { parsePendingStopIntents } from './parse-pending-stop-intents';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';

export async function removePendingStopIntent(activityID: string): Promise<void> {
  const db = await resolveCheckpointQueueDB();

  const transaction = db.transaction(PREFERENCES_STORE_NAME, 'readwrite');

  const record = await transaction.store.get(PENDING_STOP_INTENT_KEY);

  const stops = parsePendingStopIntents(record).filter((stop) => stop.activityID !== activityID);

  await transaction.store.put({ stops }, PENDING_STOP_INTENT_KEY);

  await transaction.done;
}
