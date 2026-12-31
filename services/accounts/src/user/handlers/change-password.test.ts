import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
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

test('it changes the acting user password', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
  });

  await seedSession(ctx, { id: 'this-device', userId: viewer.user.id, verified: true });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.changePassword({ password: 'newpassword123', passwordVersion: 0 });

  expect(result).toStrictEqual({ updatedID: viewer.user.id });

  const row = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', viewer.user.id)
    .executeTakeFirstOrThrow();

  expect(row.passwordHash).not.toBe(viewer.user.passwordHash);
  expect(row.passwordHash).toStartWith('$argon2id$');
  expect(row.passwordVersion).toBe(1);
});

test("it signs out the player's other devices and keeps the one that changed the password", async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
  });

  const other = await createViewer({ audience: 'service-accounts', db: ctx.db });

  await seedSession(ctx, { id: 'this-device', userId: viewer.user.id, verified: true });
  await seedSession(ctx, { id: 'signed-in', userId: viewer.user.id, verified: true });
  await seedSession(ctx, { id: 'signing-in', userId: viewer.user.id, verified: false });
  await seedSession(ctx, { id: 'another-player', userId: other.user.id, verified: true });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.changePassword({ password: 'newpassword123', passwordVersion: 0 });

  const sessions = await readSessions(ctx.db, {
    context: { actingUserID: viewer.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  const otherPlayerSessions = await readSessions(ctx.db, {
    context: { actingUserID: other.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions.map((session) => session.id)).toStrictEqual(['this-device']);
  expect(otherPlayerSessions.map((session) => session.id)).toStrictEqual(['another-player']);
});

test('it signs out a device whose sign-in was still being written when the change began', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
  });

  await seedSession(ctx, { id: 'this-device', userId: viewer.user.id, verified: true });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await using signIn = await startHeldTransaction(ctx.db);

  await createSession(signIn.trx, {
    errors: { PASSWORD_CHANGED: () => new Error('the sign-in starts before the change') },
    input: { ipAddress: '127.0.0.1', passwordVersion: 0, userID: viewer.user.id },
  });

  const change = client.changePassword({ password: 'newpassword123', passwordVersion: 0 });

  await waitForLockWaiter(ctx.db);

  await signIn.trx.commit().execute();

  await change;

  const sessions = await readSessions(ctx.db, {
    context: { actingUserID: viewer.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions.map((session) => session.id)).toStrictEqual(['this-device']);
});

test('it keeps the old password in place until the other devices are signed out', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
  });

  await seedSession(ctx, { id: 'this-device', userId: viewer.user.id, verified: true });
  await seedSession(ctx, { id: 'signed-in', userId: viewer.user.id, verified: true });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await using holder = await startHeldTransaction(ctx.db);

  await holder.trx
    .selectFrom('sessions')
    .select('id')
    .where('id', '=', 'signed-in')
    .forUpdate()
    .execute();

  const change = client.changePassword({ password: 'newpassword123', passwordVersion: 0 });

  await waitForLockWaiter(ctx.db);

  const row = await ctx.db
    .selectFrom('users')
    .select('passwordHash')
    .where('id', '=', viewer.user.id)
    .executeTakeFirstOrThrow();

  await holder.trx.commit().execute();

  await change;

  expect(row.passwordHash).toBe(viewer.user.passwordHash);
});

test('it cancels a reset link that was sent before the change', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
  });

  await seedSession(ctx, { id: 'this-device', userId: viewer.user.id, verified: true });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const link = await client.createPasswordResetToken({ id: viewer.user.id });

  await client.changePassword({ password: 'newpassword123', passwordVersion: 0 });

  await expect(
    client.resetPassword({
      id: viewer.user.id,
      password: 'from-the-old-link',
      resetToken: link.resetToken,
    }),
  ).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });
});

test('it changes nothing for a device that a takeover signed out after its call began', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
  });

  await seedSession(ctx, { id: 'this-device', userId: viewer.user.id, verified: true });
  await seedSession(ctx, { id: 'taking-over', userId: viewer.user.id, verified: false });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await client.session.verifySession({ id: 'taking-over' });

  await expect(
    client.user.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'UNAUTHORIZED', data: { reason: 'missing-session' } });

  const sessions = await readSessions(ctx.db, {
    context: { actingUserID: viewer.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  const row = await ctx.db
    .selectFrom('users')
    .select(['passwordHash', 'passwordVersion'])
    .where('id', '=', viewer.user.id)
    .executeTakeFirstOrThrow();

  expect(sessions.map((session) => session.id)).toStrictEqual(['taking-over']);
  expect(row).toStrictEqual({ passwordHash: viewer.user.passwordHash, passwordVersion: 0 });
});

test('it signs no device out when the change is refused', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
    user: { passwordVersion: 1 },
  });

  await seedSession(ctx, { id: 'this-device', userId: viewer.user.id, verified: true });
  await seedSession(ctx, { id: 'signed-in', userId: viewer.user.id, verified: true });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'PASSWORD_CHANGED' });

  const sessions = await readSessions(ctx.db, {
    context: { actingUserID: viewer.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions.map((session) => session.id)).toIncludeSameMembers(['signed-in', 'this-device']);
});

test('it rejects a caller whose token names no session with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'UNAUTHORIZED', data: { reason: 'missing-session' } });
});

test('it keeps a password that was reset after the old one was checked', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
  });

  await ctx.db
    .updateTable('users')
    .set({ passwordHash: 'the-hash-the-reset-wrote', passwordVersion: 1 })
    .where('id', '=', viewer.user.id)
    .execute();

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'PASSWORD_CHANGED' });

  const row = await ctx.db
    .selectFrom('users')
    .select('passwordHash')
    .where('id', '=', viewer.user.id)
    .executeTakeFirstOrThrow();

  expect(row.passwordHash).toBe('the-hash-the-reset-wrote');
});

test('it throws NOT_FOUND when the acting user no longer exists', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    sessionID: 'this-device',
  });

  await ctx.db.deleteFrom('users').where('id', '=', viewer.user.id).execute();

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
