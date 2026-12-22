import {
  LAST_STARTED_ACTIVITY_KEY,
  PENDING_ACTIVITY_STARTS_STORE_NAME,
  PREFERENCES_STORE_NAME,
} from './constants';
import { pickChainTipID } from './pick-chain-tip-id';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';

export async function readNextPredecessorID(avatarID: string): Promise<null | string> {
  const db = await resolveCheckpointQueueDB();

  const tx = db.transaction(
    [PENDING_ACTIVITY_STARTS_STORE_NAME, PREFERENCES_STORE_NAME],
    'readonly',
  );

  const [record, rows] = await Promise.all([
    tx.objectStore(PREFERENCES_STORE_NAME).get(`${LAST_STARTED_ACTIVITY_KEY}:${avatarID}`),
    tx.objectStore(PENDING_ACTIVITY_STARTS_STORE_NAME).getAll(),
    tx.done,
  ]);

  const lastStartedID =
    record !== undefined && 'lastActivityID' in record ? record.lastActivityID : null;

  // an outbox can hold a minted start that its last-started record never reached; the next start
  // follows it, or the two would name the same predecessor and fork the avatar's play order
  return pickChainTipID(
    rows.filter((row) => row.avatarID === avatarID),
    lastStartedID,
  );
}
