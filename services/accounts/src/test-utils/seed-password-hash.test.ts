import { expect, test } from 'bun:test';
import { createTestAccounts } from './create-test-accounts';
import { readStoredUser } from './read-stored-user';
import { seedPasswordHash } from './seed-password-hash';
import { seedUser } from './seed-user';

function setupTest() {
  return createTestAccounts();
}

test('it replaces the password hash of the named user', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  seedPasswordHash(ctx, created.user.id, 'replaced-hash');

  expect(readStoredUser(ctx.file, created.user.id)?.passwordHash).toBe('replaced-hash');
});
