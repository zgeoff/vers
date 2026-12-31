import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredUser } from '../../test-utils/read-stored-user';
import { seedPasswordHash } from '../../test-utils/seed-password-hash';
import { seedUser } from '../../test-utils/seed-user';
import { verifyPassword } from './verify-password';

function setupTest() {
  return createTestAccounts();
}

test('it verifies a correct password', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { password: 'password123' });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.verifyPassword({
    email: created.user.email,
    password: 'password123',
  });

  expect(result).toStrictEqual({ passwordVersion: 0, success: true, userID: created.user.id });
});

test('it returns success=false for an incorrect password', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { password: 'password123' });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.verifyPassword({
    email: created.user.email,
    password: 'wrongpassword',
  });

  expect(result).toStrictEqual({ success: false });
});

test('it returns success=false for an unknown email without revealing user existence', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.verifyPassword({
    email: 'nonexistent@test.com',
    password: 'password123',
  });

  expect(result).toStrictEqual({ success: false });
});

test('it returns success=false for a user without a password set', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { password: null });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.verifyPassword({
    email: created.user.email,
    password: 'password123',
  });

  expect(result).toStrictEqual({ success: false });
});

test('it verifies a legacy bcrypt hash and rehashes it as argon2id on success', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, {
    password: 'password123',
    passwordAlgorithm: 'bcrypt',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.verifyPassword({
    email: created.user.email,
    password: 'password123',
  });

  expect(result).toStrictEqual({ passwordVersion: 0, success: true, userID: created.user.id });
  expect(readStoredUser(ctx.file, created.user.id)?.passwordHash).toStartWith('$argon2');
});

test('it keeps a password reset that lands before the old password is rehashed', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, {
    password: 'old-password',
    passwordAlgorithm: 'bcrypt',
  });

  const verifying = verifyPassword(ctx.file, systemClock, {
    input: { email: created.user.email, password: 'old-password' },
  });

  seedPasswordHash(ctx, created.user.id, 'the-hash-the-reset-wrote');

  await verifying;

  expect(readStoredUser(ctx.file, created.user.id)?.passwordHash).toBe('the-hash-the-reset-wrote');
});

test('it leaves a legacy bcrypt hash untouched on a failed attempt', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, {
    password: 'password123',
    passwordAlgorithm: 'bcrypt',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.verifyPassword({
    email: created.user.email,
    password: 'wrongpassword',
  });

  expect(result).toStrictEqual({ success: false });
  expect(readStoredUser(ctx.file, created.user.id)?.passwordHash).toBe(created.user.passwordHash);
});
