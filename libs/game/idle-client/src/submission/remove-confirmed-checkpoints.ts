import { CHECKPOINT_QUEUE_STORE_NAME, PENDING_ACTIVITY_STARTS_STORE_NAME } from './constants';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';

export async function removeConfirmedCheckpoints(
  activityID: string,
  appendedHead: number,
): Promise<void> {
  if (appendedHead === 0) {
    return;
  }

  const db = await resolveCheckpointQueueDB();

  const tx = db.transaction(
    [CHECKPOINT_QUEUE_STORE_NAME, PENDING_ACTIVITY_STARTS_STORE_NAME],
    'readwrite',
  );

  // the server holds a checkpoint only on a start it holds, though its answer to that start may
  // never have come back
  await Promise.all([
    tx
      .objectStore(CHECKPOINT_QUEUE_STORE_NAME)
      .delete(IDBKeyRange.bound([activityID, 0], [activityID, appendedHead])),
    tx.objectStore(PENDING_ACTIVITY_STARTS_STORE_NAME).delete(activityID),
    tx.done,
  ]);
}
