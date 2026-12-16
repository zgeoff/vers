import { expect, test } from 'bun:test';
import { createAvatarRow } from '../composites/create-avatar-row';
import { createTestDB } from '../create-test-db';
import { createTestUser } from '../create-test-user';
import { seedAvatarItem } from './seed-avatar-item';

test('it writes an item for the avatar', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: owner.user.id });

  await seedAvatarItem(ctx, { avatarId: avatar.id });

  const stored = await ctx.db
    .selectFrom('avatarItems')
    .selectAll()
    .where('avatarId', '=', avatar.id)
    .execute();

  expect(stored).toMatchObject([{ avatarId: avatar.id, baseId: 'base_sword', rarityId: 'common' }]);
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: owner.user.id });

  await seedAvatarItem(ctx, {
    avatarId: avatar.id,
    baseId: 'base_shield',
    chainIndex: 4,
    rarityId: 'rare',
    scopeId: '2_3',
  });

  const stored = await ctx.db
    .selectFrom('avatarItems')
    .selectAll()
    .where('avatarId', '=', avatar.id)
    .execute();

  expect(stored).toMatchObject([
    { baseId: 'base_shield', chainIndex: 4, rarityId: 'rare', scopeId: '2_3' },
  ]);
});
