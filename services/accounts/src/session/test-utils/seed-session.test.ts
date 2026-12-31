import { expect, test } from 'bun:test';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredSession } from '../../test-utils/read-stored-session';
import { seedUser } from '../../test-utils/seed-user';
import { seedSession } from './seed-session';

function setupTest() {
  return createTestAccounts();
}

test('it inserts a session row owned by the given user', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id });

  expect(readStoredSession(ctx.file, session.id)?.userID).toBe(created.user.id);
});

test('it applies overrides on top of the faker-generated defaults', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const createdAt = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const session = seedSession(ctx, { createdAt, userID: created.user.id });

  expect(session).toMatchObject({ createdAt });
});
