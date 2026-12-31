import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createTestAccounts } from './create-test-accounts';
import { readStoredUser } from './read-stored-user';
import { seedUser } from './seed-user';

function setupTest() {
  return createTestAccounts();
}

test('it inserts a user with faker-defaulted fields and an argon2id password hash', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { email: 'insert-proof@test.com' });

  const row = readStoredUser(ctx.file, created.user.id);

  expect(row?.email).toBe('insert-proof@test.com');
  expect(row?.passwordHash).toStartWith('$argon2id$');
});

test('it hashes the password as legacy bcrypt when requested', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { passwordAlgorithm: 'bcrypt' });

  expect(readStoredUser(ctx.file, created.user.id)?.passwordHash).toStartWith('$2');
});

test('it leaves the password hash null when password is explicitly null', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { password: null });

  expect(created.user.passwordHash).toBeNull();
});

test('it hashes a reset token and echoes back the plaintext', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { resetToken: 'plaintext-token' });

  expect(created.resetToken).toBe('plaintext-token');

  expect(created.user.passwordResetToken).toBe(
    createHash('sha256').update('plaintext-token').digest('hex'),
  );
});
