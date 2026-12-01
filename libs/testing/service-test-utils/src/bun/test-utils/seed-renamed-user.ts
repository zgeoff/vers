import type { DB, Users } from '@vers/db';
import type { Kysely, Selectable } from 'kysely';

interface RenamedUserSeedDeps {
  readonly db: Kysely<DB>;
}

interface RenamedUserSeedInput {
  readonly name: string;
  readonly userID: string;
}

export function seedRenamedUser(
  deps: Readonly<RenamedUserSeedDeps>,
  input: Readonly<RenamedUserSeedInput>,
): Promise<Selectable<Users>> {
  return deps.db
    .updateTable('users')
    .set({ name: input.name })
    .where('id', '=', input.userID)
    .returningAll()
    .executeTakeFirstOrThrow();
}
