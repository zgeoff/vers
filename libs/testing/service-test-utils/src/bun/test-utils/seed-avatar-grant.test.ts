import { expect, test } from 'bun:test';
import { createAvatarRow } from '../composites/create-avatar-row';
import { createTestDB } from '../create-test-db';
import { createTestUser } from '../create-test-user';
import { seedAvatarGrant } from './seed-avatar-grant';

test('it writes a first-clear grant for the avatar', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: owner.user.id });

  await seedAvatarGrant(ctx, { avatarId: avatar.id });

  const stored = await ctx.db
    .selectFrom('avatarGrants')
    .selectAll()
    .where('avatarId', '=', avatar.id)
    .execute();

  expect(stored).toMatchObject([{ avatarId: avatar.id, key: '0_0', kind: 'first_clear' }]);
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: owner.user.id });

  await seedAvatarGrant(ctx, { avatarId: avatar.id, key: '10_0' });

  const stored = await ctx.db
    .selectFrom('avatarGrants')
    .selectAll()
    .where('avatarId', '=', avatar.id)
    .execute();

  expect(stored).toMatchObject([{ key: '10_0' }]);
});
