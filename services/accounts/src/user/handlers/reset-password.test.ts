import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { createSession } from '../../session/handlers/create-session';
import { readSessions } from '../../session/handlers/read-sessions';
import { seedSession } from '../../session/test-utils/seed-session';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredUser } from '../../test-utils/read-stored-user';
import { seedUser } from '../../test-utils/seed-user';
import { resetPassword } from './reset-password';

function setupTest() {
  return createTestAccounts();
}

test('it accepts the plaintext token whose hash is stored', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { resetToken: 'plaintext-token' });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.resetPassword({
    id: created.user.id,
    password: 'newpassword123',
    resetToken: 'plaintext-token',
  });

  expect(result).toStrictEqual({});

  const row = readStoredUser(ctx.file, created.user.id);

  expect(row?.passwordHash).toStartWith('$argon2id$');
  expect(row?.passwordResetToken).toBeNull();
  expect(row?.passwordResetTokenExpiresAt).toBeNull();
});

test("it deletes all of the user's sessions when the password is reset", async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { resetToken: 'plaintext-token' });

  seedSession(ctx, { userID: created.user.id });
  seedSession(ctx, { userID: created.user.id });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.resetPassword({
    id: created.user.id,
    password: 'newpassword123',
    resetToken: 'plaintext-token',
  });

  const sessions = readSessions(ctx.file, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions).toBeEmpty();
});

test('it leaves no session from a sign-in that checked the old password just before the reset', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, {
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

  const sessions = readSessions(ctx.file, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions).toBeEmpty();
});

test('it deletes a session from a sign-in that lands while the new password is being hashed', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { resetToken: 'plaintext-token' });

  const reset = resetPassword(ctx.file, systemClock, {
    errors: {
      INVALID_RESET_TOKEN: () => new Error('invalid reset token'),
      NOT_FOUND: () => new Error('not found'),
      RESET_TOKEN_EXPIRED: () => new Error('reset token expired'),
    },
    input: { id: created.user.id, password: 'newpassword123', resetToken: 'plaintext-token' },
  });

  createSession(ctx.file, systemClock, {
    errors: { PASSWORD_CHANGED: () => new Error('the sign-in lands before the reset') },
    input: {
      ipAddress: '127.0.0.1',
      passwordVersion: created.user.passwordVersion,
      userID: created.user.id,
    },
  });

  await reset;

  const sessions = readSessions(ctx.file, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions).toBeEmpty();
});

test('it rejects a password that fails the password policy', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { resetToken: 'plaintext-token' });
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

  const created = await seedUser(ctx, { resetToken: 'plaintext-token' });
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

  const created = await seedUser(ctx);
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

  const created = await seedUser(ctx, {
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
