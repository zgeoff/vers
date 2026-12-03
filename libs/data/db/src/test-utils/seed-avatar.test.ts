import { expect, test } from 'bun:test';
import { createTestDB } from '../test-support/create-test-db';
import { seedAvatar } from './seed-avatar';
import { seedUser } from './seed-user';

test('it writes an avatar owned by the user', async () => {
  await using ctx = await createTestDB();

  const user = await seedUser(ctx);
  const avatar = await seedAvatar(ctx, { userId: user.id });

  const stored = await ctx.db
    .selectFrom('avatars')
    .selectAll()
    .where('id', '=', avatar.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ id: avatar.id, userId: user.id });
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const user = await seedUser(ctx);

  await seedAvatar(ctx, { id: 'avt_override', name: 'drifter', userId: user.id });

  const stored = await ctx.db
    .selectFrom('avatars')
    .selectAll()
    .where('id', '=', 'avt_override')
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ name: 'drifter' });
});
