import { expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import { getLogger } from '@logtape/logtape';
import type { AccountsContract } from '@vers/accounts-contract';
import { toJSONWebKeySet } from '@vers/accounts-contract';
import { createEmailClient } from '@vers/email';
import { sentEmails } from '@vers/email/mocks';
import {
  createAnonymousViewer,
  createDatabaseFromTemplate,
  createTestDB,
  createTestUser,
} from '@vers/service-test-utils/bun';
import { buildRPCTestClient, resolveTestJWTKeyPair } from '@vers/test-utils';
import { waitFor } from '@zgeoff/testing';
import * as jose from 'jose';
import invariant from 'tiny-invariant';
import { createAccountsService } from './create-accounts-service';
import { createEmailJobQueue } from './email/create-email-job-queue';
import { readSessions } from './session/handlers/read-sessions';
import { seedSession } from './session/test-utils/seed-session';
import { createIdleEmailQueue } from './test-utils/create-idle-email-queue';
import { readUser } from './user/handlers/read-user';
import { readVerification } from './verification/handlers/read-verification';

async function setupTest() {
  const db = await createTestDB({ isolation: 'schema' });

  onTestFinished(() => db[Symbol.asyncDispose]());

  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  onTestFinished(() => service.stop());

  return { app: service.app, db: db.db };
}

test('it writes a user to an injected db instead of one built from env', async () => {
  const ctx = await setupTest();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await client.user.createUser({
    email: 'wired@example.com',
    name: 'Wired User',
    password: 'password123',
    username: 'wired_user',
  });

  const user = await readUser(ctx.db, { input: { email: 'wired@example.com' } });

  expect(user).toStrictEqual({
    createdAt: expect.toBeValidDate(),
    email: 'wired@example.com',
    id: expect.any(String),
    name: 'Wired User',
    seed: expect.any(Number),
    updatedAt: expect.toBeValidDate(),
    username: 'wired_user',
  });
});

test('it writes a session to an injected db instead of one built from env', async () => {
  const ctx = await setupTest();
  const created = await createTestUser(ctx.db);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await client.session.createSession({
    ipAddress: '127.0.0.1',
    passwordVersion: 0,
    userID: created.user.id,
  });

  const sessions = await readSessions(ctx.db, {
    context: { actingUserID: created.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions).toStrictEqual([
    {
      createdAt: expect.toBeValidDate(),
      expiresAt: expect.toBeValidDate(),
      id: expect.any(String),
      ipAddress: '127.0.0.1',
      updatedAt: expect.toBeValidDate(),
      userID: created.user.id,
      verified: false,
    },
  ]);
});

test('it writes a verification to an injected db instead of one built from env', async () => {
  const ctx = await setupTest();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await client.verification.createVerification({ target: 'wired@example.com', type: 'onboarding' });

  const verification = await readVerification(ctx.db, {
    input: { target: 'wired@example.com', type: 'onboarding' },
  });

  expect(verification).toStrictEqual({
    id: expect.any(String),
    target: 'wired@example.com',
    type: 'onboarding',
  });
});

test('it boots from env.DATABASE_URL when no db or queue connection string is injected', async () => {
  const service = await createAccountsService();

  onTestFinished(() => service.stop());

  expect(service.env.DATABASE_URL).toStartWith('postgres://');
});

test('it stops serving, destroys the db it built, stops its job queue and exits 0 on SIGTERM', async () => {
  const exit = mock((_code: number) => {});

  const service = await createAccountsService({
    queueConnectionString: await createDatabaseFromTemplate(),
  });

  onTestFinished(() => service.stop());

  const destroy = spyOn(service.resources.db, 'destroy');

  service.serve({ exit, port: 0 });
  process.emit('SIGTERM');

  await waitFor(() => {
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  expect(destroy).toHaveBeenCalledOnce();

  await expect(
    service.resources.queue.send('send-change-email-notification', { to: 'late@example.com' }),
  ).rejects.toThrow();
});

test('it isolates the queue to the injected connection string instead of pooling from env.DATABASE_URL', async () => {
  const enqueuedOn = await createDatabaseFromTemplate();
  const isolatedFrom = await createDatabaseFromTemplate();
  const enqueued = await createAccountsService({ queueConnectionString: enqueuedOn });

  onTestFinished(() => enqueued.stop());

  const isolated = await createAccountsService({ queueConnectionString: isolatedFrom });

  onTestFinished(() => isolated.stop());

  // sent directly through the queue, bypassing the RPC handler's own fire-and-forget drain nudge,
  // so this test's isolation assertion isn't racing that background delivery
  await enqueued.resources.queue.send('send-change-email-notification', {
    to: 'player@example.com',
  });

  const isolatedDrain = await isolated.resources.queue.drain('send-change-email-notification');

  expect(isolatedDrain).toStrictEqual({ completed: 0, failed: 0 });
});

test('it delivers a job enqueued while the process was down, once it serves and its boot drain runs', async () => {
  const queueConnectionString = await createDatabaseFromTemplate();

  const writerQueue = createEmailJobQueue({
    connectionString: queueConnectionString,
    emailClient: createEmailClient({ apiKey: 'test-api-key', from: 'test@example.com' }),
    logger: getLogger(['test-email-service']),
  });

  await writerQueue.start();

  await writerQueue.send('send-welcome', {
    to: 'player@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await writerQueue.stop();

  const service = await createAccountsService({ queueConnectionString });

  onTestFinished(() => service.stop());

  service.serve({ exit: () => {}, port: 0 });

  await waitFor(() => {
    expect(sentEmails.get('player@example.com')).toMatchObject({ to: 'player@example.com' });
  });
});

test('it publishes the signing key as one RS256 signature key whose id is its thumbprint', async () => {
  const ctx = await setupTest();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  const published = await client.session.getSigningKeys({});
  const keyPair = await resolveTestJWTKeyPair();
  const publicKey = await jose.importSPKI(keyPair.publicKeyPEM, 'RS256');
  const publicJWK = await jose.exportJWK(publicKey);
  const thumbprint = await jose.calculateJwkThumbprint(publicJWK);

  invariant(publicJWK.e !== undefined && publicJWK.n !== undefined, 'an RSA JWK carries e and n');

  expect(published).toStrictEqual({
    keys: [
      {
        alg: 'RS256',
        // oxlint-disable-next-line id-length -- RFC 7518 names the RSA key's exponent and modulus `e` and `n`
        e: publicJWK.e,
        kid: thumbprint,
        kty: 'RSA',
        // oxlint-disable-next-line id-length -- RFC 7518 names the RSA key's exponent and modulus `e` and `n`
        n: publicJWK.n,
        use: 'sig' as const,
      },
    ],
  });
});

test('it mints access tokens that verify against the published key set by key id', async () => {
  const ctx = await setupTest();
  const created = await createTestUser(ctx.db);
  const session = await seedSession(ctx, { userId: created.user.id, verified: false });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  const tokens = await client.session.verifySession({ id: session.id });
  const published = await client.session.getSigningKeys({});

  const header = jose.decodeProtectedHeader(tokens.accessToken);

  const verified = await jose.jwtVerify(
    tokens.accessToken,
    jose.createLocalJWKSet(toJSONWebKeySet(published)),
  );

  expect(header.kid).toBe(published.keys[0]?.kid);
  expect(verified.payload.sub).toBe(created.user.id);
});

test('it accepts a call from app-web', async () => {
  const ctx = await setupTest();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts', issuer: 'app-web' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await expect(
    client.verification.createVerification({ target: 'accepted@example.com', type: 'onboarding' }),
  ).toResolve();
});

test.each([
  '/rpc/email/sendWelcome',
  '/rpc/session/createSession',
  '/rpc/user/createUser',
  '/rpc/verification/createVerification',
])('it rejects a call from service-activity to %s with 403', async (path) => {
  const ctx = await setupTest();

  const viewer = await createAnonymousViewer({
    audience: 'service-accounts',
    issuer: 'service-activity',
  });

  const response = await ctx.app.handle(
    new Request(`http://test.local${path}`, {
      headers: { authorization: `Bearer ${viewer.token}` },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(403);
});

test('it writes nothing for a call it rejects', async () => {
  const ctx = await setupTest();

  const viewer = await createAnonymousViewer({
    audience: 'service-accounts',
    issuer: 'service-activity',
  });

  const response = await ctx.app.handle(
    new Request('http://test.local/rpc/verification/createVerification', {
      body: JSON.stringify({ json: { target: 'rejected@example.com', type: 'onboarding' } }),
      headers: {
        authorization: `Bearer ${viewer.token}`,
        'content-type': 'application/json',
      },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(403);

  const verification = await readVerification(ctx.db, {
    input: { target: 'rejected@example.com', type: 'onboarding' },
  });

  expect(verification).toBeNull();
});
