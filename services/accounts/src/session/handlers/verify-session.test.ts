import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { buildRPCTestClient, resolveTestJWTKeyPair } from '@vers/test-utils';
import * as jose from 'jose';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { startHeldTransaction } from '../../test-utils/start-held-transaction';
import { waitForLockWaiter } from '../../test-utils/wait-for-lock-waiter';
import { seedPendingTransaction } from '../test-utils/seed-pending-transaction';
import { seedSession } from '../test-utils/seed-session';
import { createSession } from './create-session';

async function setupTest() {
  const db = await createTestDB({ isolation: 'schema' });
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it verifies an unverified session and returns a token pair', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const session = await seedSession(ctx, { userId: created.user.id, verified: false });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  const verified = await ctx.db
    .selectFrom('sessions')
    .selectAll()
    .where('id', '=', session.id)
    .executeTakeFirstOrThrow();

  expect(verified.verified).toBeTrue();
  expect(verified.refreshToken).toBe(result.refreshToken);
});

test("it mints tokens verifiable with the signing key's public half", async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);

  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  const session = await seedSession(ctx, {
    expiresAt,
    userId: created.user.id,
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

  const created = await createTestUser(ctx.db);
  const session = await seedSession(ctx, { userId: created.user.id, verified: true });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.verifySession({ id: session.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test("it deletes the user's other verified session when a new session verifies", async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const other = await seedSession(ctx, { userId: created.user.id, verified: true });
  const session = await seedSession(ctx, { userId: created.user.id, verified: false });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  const remaining = await ctx.db
    .selectFrom('sessions')
    .select('id')
    .where('id', '=', other.id)
    .executeTakeFirst();

  expect(remaining).toBeUndefined();
});

test("it deletes the user's other unverified sessions when a session verifies", async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const other = await seedSession(ctx, { userId: created.user.id, verified: false });
  const session = await seedSession(ctx, { userId: created.user.id, verified: false });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  const remaining = await ctx.db
    .selectFrom('sessions')
    .select('id')
    .where('id', '=', other.id)
    .executeTakeFirst();

  expect(remaining).toBeUndefined();
});

test('it verifies one session and refuses the other when two verify at once', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const first = await seedSession(ctx, { userId: created.user.id, verified: false });
  const second = await seedSession(ctx, { userId: created.user.id, verified: false });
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

  const remaining = await ctx.db
    .selectFrom('sessions')
    .select('verified')
    .where('userId', '=', created.user.id)
    .execute();

  expect(remaining).toStrictEqual([{ verified: true }]);
});

test('it deletes a session that another sign-in was still writing when the verify began', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const session = await seedSession(ctx, { userId: created.user.id, verified: false });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await using signIn = await startHeldTransaction(ctx.db);

  await createSession(signIn.trx, {
    errors: { PASSWORD_CHANGED: () => new Error('nothing changes the password') },
    input: {
      ipAddress: '127.0.0.1',
      passwordVersion: created.user.passwordVersion,
      userID: created.user.id,
    },
  });

  const verifying = client.verifySession({ id: session.id });

  await waitForLockWaiter(ctx.db);

  await signIn.trx.commit().execute();

  await verifying;

  const remaining = await ctx.db
    .selectFrom('sessions')
    .select('id')
    .where('userId', '=', created.user.id)
    .execute();

  expect(remaining).toStrictEqual([{ id: session.id }]);
});

test("it leaves other users' sessions untouched", async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const otherUser = await createTestUser(ctx.db);

  const otherUsersSession = await seedSession(ctx, {
    userId: otherUser.user.id,
    verified: true,
  });

  const session = await seedSession(ctx, { userId: created.user.id, verified: false });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  const remaining = await ctx.db
    .selectFrom('sessions')
    .select('id')
    .where('id', '=', otherUsersSession.id)
    .executeTakeFirst();

  expect(remaining).toStrictEqual({ id: otherUsersSession.id });
});

test('it evicts nothing when the session was already verified', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const other = await seedSession(ctx, { userId: created.user.id, verified: true });
  const session = await seedSession(ctx, { userId: created.user.id, verified: true });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.verifySession({ id: session.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });

  const remaining = await ctx.db
    .selectFrom('sessions')
    .select('id')
    .where('id', '=', other.id)
    .executeTakeFirst();

  expect(remaining).toStrictEqual({ id: other.id });
});

test("it drops the evicted session's pending step-up transactions", async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const other = await seedSession(ctx, { userId: created.user.id, verified: true });
  const pendingTransaction = await seedPendingTransaction(ctx, { sessionId: other.id });
  const session = await seedSession(ctx, { userId: created.user.id, verified: false });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.verifySession({ id: session.id });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: expect.toBeString(),
  });

  const remaining = await ctx.db
    .selectFrom('pendingTransactions')
    .select('id')
    .where('id', '=', pendingTransaction.id)
    .executeTakeFirst();

  expect(remaining).toBeUndefined();
});
