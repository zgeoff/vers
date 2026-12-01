import type { DB } from '@vers/db';
import { toJSON } from '@vers/db';
import type { Kysely } from 'kysely';
import invariant from 'tiny-invariant';
import { updateReplayPendingChains } from '../queue/update-replay-pending-chains';
import type { HonestCheckpointRow } from './types';

interface AppendedCheckpointsSeedDeps {
  readonly db: Kysely<DB>;
}

interface AppendedCheckpointsSeedInput {
  readonly activityID: string;
  readonly avatarID: string;
  readonly checkpoints: ReadonlyArray<HonestCheckpointRow>;
}

// A later batch a client appended to a stored stream: the rows, then the activity's head and last
// hash moved to the batch's last checkpoint.
export async function seedAppendedCheckpoints(
  deps: Readonly<AppendedCheckpointsSeedDeps>,
  input: Readonly<AppendedCheckpointsSeedInput>,
): Promise<void> {
  const last = input.checkpoints.at(-1);

  invariant(last, 'an appended batch holds at least one checkpoint');

  await deps.db
    .insertInto('activityCheckpoints')
    .values(
      input.checkpoints.map((checkpoint) => ({
        activityId: input.activityID,
        hash: checkpoint.hash,
        payload: toJSON(checkpoint.payload),
        prevHash: checkpoint.prevHash,
        version: checkpoint.version,
      })),
    )
    .execute();

  await deps.db
    .updateTable('activities')
    .set({
      appendedHead: last.version,
      appendedTimeMs: Math.floor(last.payload.time),
      lastHash: last.hash,
    })
    .where('id', '=', input.activityID)
    .execute();

  await updateReplayPendingChains(deps.db, input.avatarID);
}
