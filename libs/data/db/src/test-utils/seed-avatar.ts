import { createId } from '@paralleldrive/cuid2';
import type { Insertable, Kysely, Selectable } from 'kysely';
import type { Avatars, DB } from '../schema.generated';

interface AvatarSeedDeps {
  readonly db: Kysely<DB>;
}

interface AvatarSeedInput extends Partial<Insertable<Avatars>> {
  readonly userId: string;
}

export function seedAvatar(
  deps: Readonly<AvatarSeedDeps>,
  input: Readonly<AvatarSeedInput>,
): Promise<Selectable<Avatars>> {
  return deps.db
    .insertInto('avatars')
    .values({ id: createId(), name: 'wanderer', ...input })
    .returningAll()
    .executeTakeFirstOrThrow();
}
