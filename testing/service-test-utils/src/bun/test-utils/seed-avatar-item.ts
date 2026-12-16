import type { AvatarItems, DB } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';

interface AvatarItemSeedDeps {
  readonly db: Kysely<DB>;
}

interface AvatarItemSeedInput extends Partial<Insertable<AvatarItems>> {
  readonly avatarId: string;
}

export function seedAvatarItem(
  deps: Readonly<AvatarItemSeedDeps>,
  input: Readonly<AvatarItemSeedInput>,
): Promise<Selectable<AvatarItems>> {
  return deps.db
    .insertInto('avatarItems')
    .values({
      affixes: [],
      baseId: 'base_sword',
      chainIndex: 1,
      contentVersion: '0.0.0-dev',
      keyVersion: 1,
      ordinal: 0,
      rarityId: 'common',
      scopeId: '0_0',
      scopeType: 'world_map_node',
      ...input,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}
