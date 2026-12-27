import type { CheckpointPayload } from '@vers/contract-activity';
import type { DB } from '@vers/db';
import { toJSON } from '@vers/db';
import type { Kysely } from 'kysely';

interface TamperedCheckpointSeedDeps {
  readonly db: Kysely<DB>;
}

interface TamperedCheckpointSeedInput {
  readonly activityID: string;
  readonly hash?: string;
  readonly payload: CheckpointPayload;
  readonly version: number;
}

// A stored checkpoint whose payload, and optionally its hash, differ from what the engine derived:
// no code in the repo writes a stream that disagrees with its own run.
export async function seedTamperedCheckpoint(
  deps: Readonly<TamperedCheckpointSeedDeps>,
  input: Readonly<TamperedCheckpointSeedInput>,
): Promise<void> {
  await deps.db
    .updateTable('activityCheckpoints')
    .set({
      payload: toJSON(input.payload),
      ...(input.hash !== undefined && { hash: input.hash }),
    })
    .where('activityId', '=', input.activityID)
    .where('version', '=', input.version)
    .execute();
}
