import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { seedSession } from '../test-utils/seed-session';

async function setupTest() {
  const db = await createTestDB();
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
