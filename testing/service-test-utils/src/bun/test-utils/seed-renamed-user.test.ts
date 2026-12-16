import { expect, test } from 'bun:test';
import { createTestDB } from '../create-test-db';
import { createTestUser } from '../create-test-user';
import { seedRenamedUser } from './seed-renamed-user';

test('it writes the new name on the user', async () => {
  await using ctx = await createTestDB();

  const created = await createTestUser(ctx.db, { name: 'Before' });
  const renamed = await seedRenamedUser(ctx, { name: 'After', userID: created.user.id });

  const stored = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', created.user.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ id: renamed.id, name: 'After' });
});
