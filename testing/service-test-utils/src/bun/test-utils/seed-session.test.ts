import { expect, test } from 'bun:test';
import { createTestDB } from '../create-test-db';
import { createTestUser } from '../create-test-user';
import { seedSession } from './seed-session';

test('it writes a session owned by the user', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const session = await seedSession(ctx, { userId: owner.user.id });

  const stored = await ctx.db
    .selectFrom('sessions')
    .selectAll()
    .where('id', '=', session.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ userId: owner.user.id, verified: false });
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);

  await seedSession(ctx, {
    id: 'session_verified',
    refreshToken: 'refresh-current',
    userId: owner.user.id,
    verified: true,
  });

  const stored = await ctx.db
    .selectFrom('sessions')
    .selectAll()
    .where('id', '=', 'session_verified')
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ refreshToken: 'refresh-current', verified: true });
});
