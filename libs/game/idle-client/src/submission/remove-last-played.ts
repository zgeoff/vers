import { LAST_PLAYED_KEY, PREFERENCES_STORE_NAME } from './constants';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';

export async function removeLastPlayed(activityID: string): Promise<void> {
  const db = await resolveCheckpointQueueDB();

  const tx = db.transaction(PREFERENCES_STORE_NAME, 'readwrite');

  const record = await tx.store.get(LAST_PLAYED_KEY);

  if (record !== undefined && 'playedAtMs' in record && record.activityID === activityID) {
    await tx.store.delete(LAST_PLAYED_KEY);
  }

  await tx.done;
}
