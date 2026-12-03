import { faker } from '@faker-js/faker';
import { createId } from '@paralleldrive/cuid2';
import type { Avatars, DB } from '@vers/db';
import { createTestUser } from '@vers/service-test-utils/bun';
import type { Insertable, Kysely, Selectable } from 'kysely';

interface AvatarSeedDeps {
  readonly db: Kysely<DB>;
}

export async function seedAvatar(
  deps: Readonly<AvatarSeedDeps>,
  input: Readonly<Partial<Insertable<Avatars>>> = {},
): Promise<Selectable<Avatars>> {
  let userId = input.userId;

  if (userId === undefined) {
    const created = await createTestUser(deps.db);

    userId = created.user.id;
  }

  return deps.db
    .insertInto('avatars')
    .values({
      id: createId(),
      name: faker.string.alpha({ casing: 'lower', length: { max: 12, min: 6 } }),
      seed: faker.number.int({ max: 2 ** 31 - 1, min: 0 }),
      ...input,
      userId,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}
