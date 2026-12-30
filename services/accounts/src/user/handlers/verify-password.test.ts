import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { waitForLockWaiter } from '../../test-utils/wait-for-lock-waiter';

interface SetupTestConfig {
  readonly isolation?: 'schema';
}

async function setupTest(config: Readonly<SetupTestConfig> = {}) {
  const db = await createTestDB(config);
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it verifies a correct password', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, { password: 'password123' });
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

  const created = await createTestUser(ctx.db, { password: 'password123' });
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

  const created = await createTestUser(ctx.db, { password: null });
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

  const created = await createTestUser(ctx.db, {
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

  const row = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', created.user.id)
    .executeTakeFirstOrThrow();

  expect(row.passwordHash).toStartWith('$argon2');
});

test('it keeps a password reset that lands while the old password is being rehashed', async () => {
  await using ctx = await setupTest({ isolation: 'schema' });

  const created = await createTestUser(ctx.db, {
    password: 'old-password',
    passwordAlgorithm: 'bcrypt',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const reset = await ctx.db.startTransaction().execute();

  await reset
    .updateTable('users')
    .set({ passwordHash: 'the-hash-the-reset-wrote' })
    .where('id', '=', created.user.id)
    .execute();

  const verifying = client.verifyPassword({
    email: created.user.email,
    password: 'old-password',
  });

  await waitForLockWaiter(ctx.db);

  await reset.commit().execute();

  await verifying;

  const row = await ctx.db
    .selectFrom('users')
    .select('passwordHash')
    .where('id', '=', created.user.id)
    .executeTakeFirstOrThrow();

  expect(row.passwordHash).toBe('the-hash-the-reset-wrote');
});

test('it leaves a legacy bcrypt hash untouched on a failed attempt', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, {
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

  const row = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', created.user.id)
    .executeTakeFirstOrThrow();

  expect(row.passwordHash).toBe(created.user.passwordHash);
});
