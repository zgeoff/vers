import { createId } from '@paralleldrive/cuid2';
import type { ActivityCheckpoints, DB } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';

interface ActivityCheckpointSeedDeps {
  readonly db: Kysely<DB>;
}

interface ActivityCheckpointSeedInput extends Partial<Insertable<ActivityCheckpoints>> {
  readonly activityId: string;
}

export function seedActivityCheckpoint(
  deps: Readonly<ActivityCheckpointSeedDeps>,
  input: Readonly<ActivityCheckpointSeedInput>,
): Promise<Selectable<ActivityCheckpoints>> {
  return deps.db
    .insertInto('activityCheckpoints')
    .values({
      hash: createId(),
      payload: {},
      prevHash: createId(),
      version: 1,
      ...input,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}
