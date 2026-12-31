import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';

interface RemovedUserSeedDeps {
  readonly db: Kysely<DB>;
}

interface RemovedUserSeedInput {
  readonly userID: string;
}

// a user gone with their avatars, and with everything that cascades from either
export async function seedRemovedUser(
  deps: Readonly<RemovedUserSeedDeps>,
  input: Readonly<RemovedUserSeedInput>,
): Promise<void> {
  await deps.db.deleteFrom('avatars').where('userId', '=', input.userID).execute();
  await deps.db.deleteFrom('users').where('id', '=', input.userID).execute();
}
