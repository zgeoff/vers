import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient, resolveTestJWTKeyPair } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import * as jose from 'jose';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredPendingTransaction } from '../../test-utils/read-stored-pending-transaction';
import { readStoredSession } from '../../test-utils/read-stored-session';
import { seedUser } from '../../test-utils/seed-user';
import { seedPendingTransaction } from '../test-utils/seed-pending-transaction';
import { seedSession } from '../test-utils/seed-session';
import { createSession } from './create-session';
import { readSessions } from './read-sessions';
import { verifySession } from './verify-session';

function setupTest() {
  return createTestAccounts();
}

test('it verifies an unverified session and returns a token pair', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id, verified: false });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  const verified = readStoredSession(ctx.file, session.id);

  expect(verified?.verified).toBeTrue();
  expect(verified?.refreshToken).toBe(result.refreshToken);
});

test("it mints tokens verifiable with the signing key's public half", async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  const session = seedSession(ctx, {
    expiresAt,
    userID: created.user.id,
    verified: false,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });
  const keyPair = await resolveTestJWTKeyPair();
  const publicKey = await jose.importSPKI(keyPair.publicKeyPEM, 'RS256');
  const accessVerification = await jose.jwtVerify(result.accessToken, publicKey);

  expect(accessVerification.payload.sub).toBe(created.user.id);
  expect(accessVerification.payload.iss).toBe('service-accounts-test');
  expect(accessVerification.payload.aud).toBe('service-accounts-test');

  expect(accessVerification.payload.exp).toBeWithin(
    Math.floor((Date.now() + 15 * 60 * 1000 - 5000) / 1000),
    Math.floor((Date.now() + 15 * 60 * 1000 + 5000) / 1000),
  );

  const refreshVerification = await jose.jwtVerify(result.refreshToken, publicKey);

  expect(refreshVerification.payload.exp).toBe(Math.floor(expiresAt.getTime() / 1000));
});

test('it throws NOT_FOUND for a session that does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.verifySession({ id: 'does-not-exist' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws NOT_FOUND for a session that is already verified', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id, verified: true });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.verifySession({ id: session.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test("it deletes the user's other verified session when a new session verifies", async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const other = seedSession(ctx, { userID: created.user.id, verified: true });
  const session = seedSession(ctx, { userID: created.user.id, verified: false });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  expect(readStoredSession(ctx.file, other.id)).toBeUndefined();
});

test("it deletes the user's other unverified sessions when a session verifies", async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const other = seedSession(ctx, { userID: created.user.id, verified: false });
  const session = seedSession(ctx, { userID: created.user.id, verified: false });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  expect(readStoredSession(ctx.file, other.id)).toBeUndefined();
});

test('it verifies one session and refuses the other when two verify at once', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const first = seedSession(ctx, { userID: created.user.id, verified: false });
  const second = seedSession(ctx, { userID: created.user.id, verified: false });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const outcomes = await Promise.allSettled([
    client.verifySession({ id: first.id }),
    client.verifySession({ id: second.id }),
  ]);

  expect(outcomes).toIncludeSameMembers([
    { status: 'fulfilled', value: expect.toBeObject() },
    { reason: expect.objectContaining({ code: 'NOT_FOUND' }), status: 'rejected' },
  ]);

  const remaining = readSessions(ctx.file, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(remaining.map((session) => session.verified)).toStrictEqual([true]);
});

test('it deletes a session that another sign-in writes while the tokens are being signed', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id, verified: false });

  const keyPair = await jose.generateKeyPair('RS256');

  const verifying = verifySession(
    ctx.file,
    {
      apiIdentifier: 'vers-test',
      clock: systemClock,
      keyID: 'key-thumbprint',
      signingKey: keyPair.privateKey,
    },
    {
      errors: { NOT_FOUND: () => new Error('not found') },
      input: { id: session.id },
    },
  );

  createSession(ctx.file, systemClock, {
    errors: { PASSWORD_CHANGED: () => new Error('nothing changes the password') },
    input: {
      ipAddress: '127.0.0.1',
      passwordVersion: created.user.passwordVersion,
      userID: created.user.id,
    },
  });

  await verifying;

  const remaining = readSessions(ctx.file, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(remaining.map((stored) => stored.id)).toStrictEqual([session.id]);
});

test("it leaves other users' sessions untouched", async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);
  const otherUser = await seedUser(ctx);

  const otherUsersSession = seedSession(ctx, {
    userID: otherUser.user.id,
    verified: true,
  });

  const session = seedSession(ctx, { userID: created.user.id, verified: false });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  expect(readStoredSession(ctx.file, otherUsersSession.id)?.id).toBe(otherUsersSession.id);
});

test('it evicts nothing when the session was already verified', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const other = seedSession(ctx, { userID: created.user.id, verified: false });
  const session = seedSession(ctx, { userID: created.user.id, verified: true });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.verifySession({ id: session.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });

  expect(readStoredSession(ctx.file, other.id)?.id).toBe(other.id);
});

test("it drops the evicted session's pending step-up transactions", async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const other = seedSession(ctx, { userID: created.user.id, verified: true });
  const pendingTransaction = seedPendingTransaction(ctx, { sessionID: other.id });
  const session = seedSession(ctx, { userID: created.user.id, verified: false });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  expect(readStoredPendingTransaction(ctx.file, pendingTransaction.id)).toBeUndefined();
});
