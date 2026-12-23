import type { ActivityData } from '@vers/contract-activity';
import {
  LAST_STARTED_ACTIVITY_KEY,
  PENDING_ACTIVITY_STARTS_STORE_NAME,
  PREFERENCES_STORE_NAME,
} from './constants';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';

// the server settles a start only after the predecessor it names, so nothing on the device may go on
// naming a start that will never be sent
export async function removeMintedActivityStart(row: Readonly<ActivityData>): Promise<void> {
  const db = await resolveCheckpointQueueDB();

  const tx = db.transaction(
    [PENDING_ACTIVITY_STARTS_STORE_NAME, PREFERENCES_STORE_NAME],
    'readwrite',
  );

  const startStore = tx.objectStore(PENDING_ACTIVITY_STARTS_STORE_NAME);
  const preferences = tx.objectStore(PREFERENCES_STORE_NAME);
  const key = `${LAST_STARTED_ACTIVITY_KEY}:${row.avatarID}`;
  const predecessorActivityID = row.predecessorActivityID;

  const [starts, lastStarted] = await Promise.all([startStore.getAll(), preferences.get(key)]);

  const successors = starts.filter((start) => start.predecessorActivityID === row.id);

  const isLastStarted =
    lastStarted !== undefined &&
    'lastActivityID' in lastStarted &&
    lastStarted.lastActivityID === row.id;

  await Promise.all([
    startStore.delete(row.id),
    ...successors.map((start) => startStore.put({ ...start, predecessorActivityID })),
    ...(isLastStarted
      ? [
          predecessorActivityID === null
            ? preferences.delete(key)
            : preferences.put(
                { avatarID: row.avatarID, lastActivityID: predecessorActivityID },
                key,
              ),
        ]
      : []),
    tx.done,
  ]);
}
