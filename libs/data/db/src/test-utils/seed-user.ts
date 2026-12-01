import { createId } from '@paralleldrive/cuid2';
import type { Insertable, Kysely, Selectable } from 'kysely';
import type { DB, Users } from '../schema.generated';

interface UserSeedDeps {
  readonly db: Kysely<DB>;
}

export function seedUser(
  deps: Readonly<UserSeedDeps>,
  input: Readonly<Partial<Insertable<Users>>> = {},
): Promise<Selectable<Users>> {
  const id = createId();

  return deps.db
    .insertInto('users')
    .values({ email: `${id}@example.com`, id, name: 'Seeded User', username: id, ...input })
    .returningAll()
    .executeTakeFirstOrThrow();
}
