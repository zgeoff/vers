import { expect, test } from 'bun:test';
import { createAvatarRow } from '../composites/create-avatar-row';
import { createTestDB } from '../create-test-db';
import { createTestUser } from '../create-test-user';
import { seedRemovedUser } from './seed-removed-user';

test('it removes the user', async () => {
  await using ctx = await createTestDB();

  const created = await createTestUser(ctx.db);

  await seedRemovedUser(ctx, { userID: created.user.id });

  const rows = await ctx.db
    .selectFrom('users')
    .select('id')
    .where('id', '=', created.user.id)
    .execute();

  expect(rows).toStrictEqual([]);
});

test('it removes the avatars the user owned', async () => {
  await using ctx = await createTestDB();

  const created = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: created.user.id });

  await seedRemovedUser(ctx, { userID: created.user.id });

  const rows = await ctx.db
    .selectFrom('avatars')
    .select('id')
    .where('id', '=', avatar.id)
    .execute();

  expect(rows).toStrictEqual([]);
});
