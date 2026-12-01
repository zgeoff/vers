import { expect, test } from 'bun:test';
import { createTestDB } from '../test-support/create-test-db';
import { seedUser } from './seed-user';

test('it writes a user with generated identity fields', async () => {
  await using ctx = await createTestDB();

  const user = await seedUser(ctx);

  const stored = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', user.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ id: user.id, passwordHash: null });
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  await seedUser(ctx, { email: 'status-reader@example.com', id: 'usr_status_reader' });

  const stored = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', 'usr_status_reader')
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ email: 'status-reader@example.com' });
});
