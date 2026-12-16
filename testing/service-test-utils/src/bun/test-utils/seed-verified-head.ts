import type { Activities, DB } from '@vers/db';
import type { Kysely, Selectable } from 'kysely';

interface VerifiedHeadSeedDeps {
  readonly db: Kysely<DB>;
}

interface VerifiedHeadSeedInput {
  readonly activityID: string;
  readonly verifiedAt?: Date;
  readonly verifiedHead: number;
}

// A proof landing on an activity that already exists
export function seedVerifiedHead(
  deps: Readonly<VerifiedHeadSeedDeps>,
  input: Readonly<VerifiedHeadSeedInput>,
): Promise<Selectable<Activities>> {
  return deps.db
    .updateTable('activities')
    .set({
      verifiedHead: input.verifiedHead,
      ...(input.verifiedAt !== undefined && { verifiedAt: input.verifiedAt }),
    })
    .where('id', '=', input.activityID)
    .returningAll()
    .executeTakeFirstOrThrow();
}
