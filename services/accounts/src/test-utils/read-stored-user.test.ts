import { expect, test } from 'bun:test';
import { createTestAccounts } from './create-test-accounts';
import { readStoredUser } from './read-stored-user';
import { seedUser } from './seed-user';

function setupTest() {
  return createTestAccounts();
}

test('it reads the stored user with the given id', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, {
    passwordResetTokenExpiresAt: new Date('2030-01-01T00:00:00.000Z'),
  });

  expect(readStoredUser(ctx.file, created.user.id)).toStrictEqual(created.user);
});

test('it reads nothing for an id that is not stored', async () => {
  await using ctx = await setupTest();

  expect(readStoredUser(ctx.file, 'does-not-exist')).toBeUndefined();
});
