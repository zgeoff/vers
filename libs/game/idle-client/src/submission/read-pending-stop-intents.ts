import { PENDING_STOP_INTENT_KEY, PREFERENCES_STORE_NAME } from './constants';
import { parsePendingStopIntents } from './parse-pending-stop-intents';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';
import type { PendingStopIntent } from './types';

export async function readPendingStopIntents(): Promise<ReadonlyArray<PendingStopIntent>> {
  const db = await resolveCheckpointQueueDB();
  const record = await db.get(PREFERENCES_STORE_NAME, PENDING_STOP_INTENT_KEY);

  return parsePendingStopIntents(record);
}
