import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';

interface RemovedUserSeedDeps {
  readonly db: Kysely<DB>;
}

interface RemovedUserSeedInput {
  readonly userID: string;
}

// A user gone with everything that cascades from it: no lib-reachable code removes a user.
export async function seedRemovedUser(
  deps: Readonly<RemovedUserSeedDeps>,
  input: Readonly<RemovedUserSeedInput>,
): Promise<void> {
  await deps.db.deleteFrom('users').where('id', '=', input.userID).execute();
}
