import { PENDING_STOP_INTENT_KEY, PREFERENCES_STORE_NAME } from './constants';
import { parsePendingStopIntents } from './parse-pending-stop-intents';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';
import type { PendingStopIntent } from './types';

export async function writePendingStopIntent(intent: Readonly<PendingStopIntent>): Promise<void> {
  const db = await resolveCheckpointQueueDB();

  const transaction = db.transaction(PREFERENCES_STORE_NAME, 'readwrite');

  const record = await transaction.store.get(PENDING_STOP_INTENT_KEY);

  const held = parsePendingStopIntents(record);

  if (!held.some((stop) => stop.activityID === intent.activityID)) {
    await transaction.store.put({ stops: [...held, intent] }, PENDING_STOP_INTENT_KEY);
  }

  await transaction.done;
}
