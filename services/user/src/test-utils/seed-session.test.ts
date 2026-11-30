import { expect, test } from 'bun:test';
import { createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { seedSession } from './seed-session';

test('it inserts a session row for a given owner with faker-generated defaults', async () => {
  await using testDB = await createTestDB();

  const created = await createTestUser(testDB.db);
  const session = await seedSession(testDB, { userId: created.user.id });

  const row = await testDB.db
    .selectFrom('sessions')
    .selectAll()
    .where('id', '=', session.id)
    .executeTakeFirstOrThrow();

  expect(row.userId).toBe(created.user.id);
});
