import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import { createSession } from '../../session/handlers/create-session';
import { readSessions } from '../../session/handlers/read-sessions';
import { seedSession } from '../../session/test-utils/seed-session';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredUser } from '../../test-utils/read-stored-user';
import { seedRemovedUser } from '../../test-utils/seed-removed-user';
import { seedUser } from '../../test-utils/seed-user';
import { seedViewer } from '../../test-utils/seed-viewer';
import { changePassword } from './change-password';

function setupTest() {
  return createTestAccounts();
}

test('it changes the acting user password', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, { sessionID: 'this-device' });

  seedSession(ctx, { id: 'this-device', userID: viewer.user.id, verified: true });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.changePassword({ password: 'newpassword123', passwordVersion: 0 });

  expect(result).toStrictEqual({ updatedID: viewer.user.id });

  const row = readStoredUser(ctx.file, viewer.user.id);

  expect(row?.passwordHash).not.toBe(viewer.user.passwordHash);
  expect(row?.passwordHash).toStartWith('$argon2id$');
  expect(row?.passwordVersion).toBe(1);
});

test("it signs out the player's other devices and keeps the one that changed the password", async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, { sessionID: 'this-device' });
  const other = await seedViewer(ctx);

  seedSession(ctx, { id: 'this-device', userID: viewer.user.id, verified: true });
  seedSession(ctx, { id: 'signing-in', userID: viewer.user.id, verified: false });
  seedSession(ctx, { id: 'another-player', userID: other.user.id, verified: true });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.changePassword({ password: 'newpassword123', passwordVersion: 0 });

  const sessions = readSessions(ctx.file, {
    context: { actingUserID: viewer.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  const otherPlayerSessions = readSessions(ctx.file, {
    context: { actingUserID: other.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions.map((session) => session.id)).toStrictEqual(['this-device']);
  expect(otherPlayerSessions.map((session) => session.id)).toStrictEqual(['another-player']);
});

test('it signs out a device that signs in while the new password is being hashed', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  seedSession(ctx, { id: 'this-device', userID: created.user.id, verified: true });

  const change = changePassword(ctx.file, systemClock, {
    context: { actingSessionID: 'this-device', actingUserID: created.user.id },
    errors: {
      NOT_FOUND: () => new Error('not found'),
      PASSWORD_CHANGED: () => new Error('password changed'),
      UNAUTHORIZED: () => new Error('unauthorized'),
    },
    input: { password: 'newpassword123', passwordVersion: 0 },
  });

  createSession(ctx.file, systemClock, {
    errors: { PASSWORD_CHANGED: () => new Error('the sign-in lands before the change') },
    input: { ipAddress: '127.0.0.1', passwordVersion: 0, userID: created.user.id },
  });

  await change;

  const sessions = readSessions(ctx.file, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions.map((session) => session.id)).toStrictEqual(['this-device']);
});

test('it cancels a reset link that was sent before the change', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, { sessionID: 'this-device' });

  seedSession(ctx, { id: 'this-device', userID: viewer.user.id, verified: true });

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

  const viewer = await seedViewer(ctx, { sessionID: 'this-device' });

  seedSession(ctx, { id: 'this-device', userID: viewer.user.id, verified: true });
  seedSession(ctx, { id: 'taking-over', userID: viewer.user.id, verified: false });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await client.session.verifySession({ id: 'taking-over' });

  await expect(
    client.user.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'UNAUTHORIZED', data: { reason: 'missing-session' } });

  const sessions = readSessions(ctx.file, {
    context: { actingUserID: viewer.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  const row = readStoredUser(ctx.file, viewer.user.id);

  expect(sessions.map((session) => session.id)).toStrictEqual(['taking-over']);
  expect(row).toMatchObject({ passwordHash: viewer.user.passwordHash, passwordVersion: 0 });
});

test('it signs no device out when the change is refused', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, {
    sessionID: 'this-device',
    user: { passwordVersion: 1 },
  });

  seedSession(ctx, { id: 'this-device', userID: viewer.user.id, verified: true });
  seedSession(ctx, { id: 'signing-in', userID: viewer.user.id, verified: false });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'PASSWORD_CHANGED' });

  const sessions = readSessions(ctx.file, {
    context: { actingUserID: viewer.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions.map((session) => session.id)).toIncludeSameMembers(['signing-in', 'this-device']);
});

test('it rejects a caller whose token names no session with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'UNAUTHORIZED', data: { reason: 'missing-session' } });
});

test('it keeps a password that was reset after the old one was checked', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, {
    sessionID: 'this-device',
    user: { password: 'reset-password', passwordVersion: 1 },
  });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'PASSWORD_CHANGED' });

  expect(readStoredUser(ctx.file, viewer.user.id)?.passwordHash).toBe(viewer.user.passwordHash);
});

test('it throws NOT_FOUND when the acting user no longer exists', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, { sessionID: 'this-device' });

  seedRemovedUser(ctx, viewer.user.id);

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
