import { expect, mock, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AccountsContract } from '@vers/accounts-contract';
import { toJSONWebKeySet } from '@vers/accounts-contract';
import * as mail from '@vers/mail-resend';
import { sentEmails } from '@vers/mail-resend/mocks';
import { createServiceRoutes } from '@vers/service-http';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { openBunEngine } from '@vers/sqlite-bun';
import { buildRPCTestClient, resolveTestJWTKeyPair } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import { updateEnv, waitFor } from '@zgeoff/testing';
import * as jose from 'jose';
import invariant from 'tiny-invariant';
import { createAccountsService } from './create-accounts-service';
import { readSessions } from './session/handlers/read-sessions';
import { seedSession } from './session/test-utils/seed-session';
import { createTestAccounts } from './test-utils/create-test-accounts';
import { openTestFile } from './test-utils/open-test-file';
import { seedUser } from './test-utils/seed-user';
import { readUser } from './user/handlers/read-user';
import { readVerification } from './verification/handlers/read-verification';

async function setupTest() {
  const accounts = await createTestAccounts();

  onTestFinished(() => accounts.stop());

  const folder = await mkdtemp(join(tmpdir(), 'accounts-service-'));

  onTestFinished(() => rm(folder, { force: true, recursive: true }));

  return { app: accounts.app, file: accounts.file, path: join(folder, 'accounts.db') };
}

test('it writes a user to its file', async () => {
  const ctx = await setupTest();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await client.user.createUser({
    email: 'wired@example.com',
    name: 'Wired User',
    password: 'password123',
    username: 'wired_user',
  });

  const user = readUser(ctx.file, { input: { email: 'wired@example.com' } });

  expect(user).toStrictEqual({
    createdAt: expect.toBeValidDate(),
    email: 'wired@example.com',
    id: expect.any(String),
    name: 'Wired User',
    updatedAt: expect.toBeValidDate(),
    username: 'wired_user',
  });
});

test('it writes a session to its file', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await client.session.createSession({
    ipAddress: '127.0.0.1',
    passwordVersion: 0,
    userID: seeded.user.id,
  });

  const sessions = readSessions(ctx.file, {
    context: { actingUserID: seeded.user.id },
    errors: { UNAUTHORIZED: () => new Error('the read names its acting user') },
  });

  expect(sessions).toStrictEqual([
    {
      createdAt: expect.toBeValidDate(),
      expiresAt: expect.toBeValidDate(),
      id: expect.any(String),
      ipAddress: '127.0.0.1',
      updatedAt: expect.toBeValidDate(),
      userID: seeded.user.id,
      verified: false,
    },
  ]);
});

test('it writes a verification to its file', async () => {
  const ctx = await setupTest();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  await client.verification.createVerification({ target: 'wired@example.com', type: 'onboarding' });

  const verification = readVerification(ctx.file, systemClock, {
    input: { target: 'wired@example.com', type: 'onboarding' },
  });

  expect(verification).toStrictEqual({
    id: expect.any(String),
    target: 'wired@example.com',
    type: 'onboarding',
  });
});

test('it keeps its accounts in the file that env.FILE names', async () => {
  const ctx = await setupTest();

  updateEnv('FILE', ctx.path);

  const service = await createAccountsService({
    createServiceRoutes,
    mail,
    openEngine: openBunEngine,
  });

  const seeded = await seedUser(service.resources);

  await service.stop();

  const file = openTestFile(ctx.path);

  onTestFinished(() => {
    file.close();
  });

  expect(readUser(file, { input: { id: seeded.user.id } })?.email).toBe(seeded.user.email);
});

test('it stops serving, closes its file and exits 0 on SIGTERM', async () => {
  const exit = mock((_code: number) => {});

  const accounts = await createAccountsService({
    createServiceRoutes,
    mail,
    openEngine: openBunEngine,
  });

  onTestFinished(() => accounts.stop());

  accounts.serve({ exit, port: 0 });
  process.emit('SIGTERM');

  await waitFor(() => {
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  expect(() => readUser(accounts.resources.file, { input: { id: 'anyone' } })).toThrow();
});

test('it delivers an email that was stored while the service was down', async () => {
  const ctx = await setupTest();
  const down = await createTestAccounts({ path: ctx.path });

  down.queue.send('send-welcome', {
    to: 'player@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await down.stop();

  updateEnv('FILE', ctx.path);

  const service = await createAccountsService({
    createServiceRoutes,
    mail,
    openEngine: openBunEngine,
  });

  onTestFinished(() => service.stop());

  service.serve({ exit: () => {}, port: 0 });

  await waitFor(() => {
    expect(sentEmails.get('player@example.com')).toMatchObject({
      from: process.env['EMAIL_FROM'],
      plainText: expect.stringContaining('123456'),
      subject: 'Welcome to vers — verify your account',
      to: 'player@example.com',
    });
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
  const seeded = await seedUser(ctx);

  const session = seedSession(ctx, { userID: seeded.user.id, verified: false });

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
  expect(verified.payload.sub).toBe(seeded.user.id);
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

  const verification = readVerification(ctx.file, systemClock, {
    input: { target: 'rejected@example.com', type: 'onboarding' },
  });

  expect(verification).toBeNull();
});
