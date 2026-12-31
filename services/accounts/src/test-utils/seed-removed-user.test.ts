import { expect, test } from 'bun:test';
import { createTestAccounts } from './create-test-accounts';
import { readStoredUser } from './read-stored-user';
import { seedRemovedUser } from './seed-removed-user';
import { seedUser } from './seed-user';

function setupTest() {
  return createTestAccounts();
}

test('it removes the named user', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  seedRemovedUser(ctx, created.user.id);

  expect(readStoredUser(ctx.file, created.user.id)).toBeUndefined();
});
