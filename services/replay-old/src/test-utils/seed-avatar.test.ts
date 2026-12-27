import { expect, test } from 'bun:test';
import { createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { seedAvatar } from './seed-avatar';

test('it writes an avatar owned by a user it creates', async () => {
  await using ctx = await createTestDB();

  const avatar = await seedAvatar(ctx);

  const user = await ctx.db
    .selectFrom('users')
    .select('id')
    .where('id', '=', avatar.userId)
    .executeTakeFirstOrThrow();

  expect(user.id).toBe(avatar.userId);
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await seedAvatar(ctx, { name: 'wanderer', seed: 7, userId: owner.user.id });

  const stored = await ctx.db
    .selectFrom('avatars')
    .selectAll()
    .where('id', '=', avatar.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ name: 'wanderer', seed: 7, userId: owner.user.id });
});
