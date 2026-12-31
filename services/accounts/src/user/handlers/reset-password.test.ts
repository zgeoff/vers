import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import invariant from 'tiny-invariant';
import { createAccountsService } from '../../create-accounts-service';
import { createSession } from '../../session/handlers/create-session';
import { readSessions } from '../../session/handlers/read-sessions';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { startHeldTransaction } from '../../test-utils/start-held-transaction';
import { waitForLockWaiter } from '../../test-utils/wait-for-lock-waiter';
import { seedSession } from '../test-utils/seed-session';

async function setupTest() {
  const db = await createTestDB({ isolation: 'schema' });
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it accepts the plaintext token whose hash is stored', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, { resetToken: 'plaintext-token' });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.resetPassword({
    id: created.user.id,
    password: 'newpassword123',
    resetToken: 'plaintext-token',
  });

  expect(result).toStrictEqual({});

  const row = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', created.user.id)
    .executeTakeFirstOrThrow();

  expect(row.passwordHash).toStartWith('$argon2id$');
  expect(row.passwordResetToken).toBeNull();
  expect(row.passwordResetTokenExpiresAt).toBeNull();
});

test("it deletes all of the user's sessions when the password is reset", async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, { resetToken: 'plaintext-token' });

  await seedSession(ctx, { userId: created.user.id });
  await seedSession(ctx, { userId: created.user.id });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.resetPassword({
    id: created.user.id,
    password: 'newpassword123',
    resetToken: 'plaintext-token',
  });

  const sessions = await ctx.db
    .selectFrom('sessions')
    .selectAll()
    .where('userId', '=', created.user.id)
    .execute();

  expect(sessions).toBeEmpty();
});

test('it leaves no session from a sign-in that checked the old password just before the reset', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, {
    password: 'old-password',
    resetToken: 'plaintext-token',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  const verified = await client.user.verifyPassword({
    email: created.user.email,
    password: 'old-password',
  });

  invariant(verified.success, 'the old password is right until the reset');

  await client.user.resetPassword({
    id: created.user.id,
    password: 'newpassword123',
    resetToken: 'plaintext-token',
  });

  await expect(
    client.session.createSession({
      ipAddress: '127.0.0.1',
      passwordVersion: verified.passwordVersion,
      userID: verified.userID,
    }),
  ).rejects.toMatchObject({ code: 'PASSWORD_CHANGED' });

  const sessions = await readSessions(ctx.db, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions).toBeEmpty();
});

test('it deletes a session that a sign-in was still writing when the reset began', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, { resetToken: 'plaintext-token' });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await using signIn = await startHeldTransaction(ctx.db);

  await createSession(signIn.trx, {
    errors: { PASSWORD_CHANGED: () => new Error('the sign-in starts before the reset') },
    input: {
      ipAddress: '127.0.0.1',
      passwordVersion: created.user.passwordVersion,
      userID: created.user.id,
    },
  });

  const reset = client.resetPassword({
    id: created.user.id,
    password: 'newpassword123',
    resetToken: 'plaintext-token',
  });

  await waitForLockWaiter(ctx.db);

  await signIn.trx.commit().execute();

  await reset;

  const sessions = await readSessions(ctx.db, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions).toBeEmpty();
});

test('it rejects a password that fails the password policy', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, { resetToken: 'plaintext-token' });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.resetPassword({
      id: created.user.id,
      password: 'short',
      resetToken: 'plaintext-token',
    }),
  ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
});

test('it throws NOT_FOUND when the user does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.resetPassword({
      id: 'nonexistent-id',
      password: 'newpassword123',
      resetToken: 'some-token',
    }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

test('it rejects a wrong token with INVALID_RESET_TOKEN', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, { resetToken: 'plaintext-token' });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.resetPassword({
      id: created.user.id,
      password: 'newpassword123',
      resetToken: 'wrong-token',
    }),
  ).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });
});

test('it rejects a request when no reset token has been requested', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.resetPassword({
      id: created.user.id,
      password: 'newpassword123',
      resetToken: 'any-token',
    }),
  ).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });
});

test('it rejects an expired reset token with RESET_TOKEN_EXPIRED', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, {
    passwordResetTokenExpiresAt: new Date(Date.now() - 1000 * 60 * 10),
    resetToken: 'plaintext-token',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.resetPassword({
      id: created.user.id,
      password: 'newpassword123',
      resetToken: 'plaintext-token',
    }),
  ).rejects.toMatchObject({ code: 'RESET_TOKEN_EXPIRED' });
});
