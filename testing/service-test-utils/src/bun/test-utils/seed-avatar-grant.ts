import type { AvatarGrants, DB } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';

interface AvatarGrantSeedDeps {
  readonly db: Kysely<DB>;
}

interface AvatarGrantSeedInput extends Partial<Insertable<AvatarGrants>> {
  readonly avatarId: string;
}

export function seedAvatarGrant(
  deps: Readonly<AvatarGrantSeedDeps>,
  input: Readonly<AvatarGrantSeedInput>,
): Promise<Selectable<AvatarGrants>> {
  return deps.db
    .insertInto('avatarGrants')
    .values({ key: '0_0', kind: 'first_clear', ...input })
    .returningAll()
    .executeTakeFirstOrThrow();
}
