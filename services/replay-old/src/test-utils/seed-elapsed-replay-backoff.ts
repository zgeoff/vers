import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';

interface ElapsedReplayBackoffSeedDeps {
  readonly db: Kysely<DB>;
}

interface ElapsedReplayBackoffSeedInput {
  readonly activityID: string;
  readonly backoffUntil?: Date;
}

// An activity whose replay backoff window has already ended: the production backoff only ever sets
// a deadline in the future, and the test cannot wait it out.
export async function seedElapsedReplayBackoff(
  deps: Readonly<ElapsedReplayBackoffSeedDeps>,
  input: Readonly<ElapsedReplayBackoffSeedInput>,
): Promise<void> {
  await deps.db
    .updateTable('activities')
    .set({ replayBackoffUntil: input.backoffUntil ?? new Date(Date.now() - 1000) })
    .where('id', '=', input.activityID)
    .execute();
}
