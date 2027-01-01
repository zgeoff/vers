import { expect, mock, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getLogger } from '@logtape/logtape';
import { toJSONWebKeySet } from '@vers/accounts-contract';
import * as mail from '@vers/mail-resend';
import { RESEND_ENDPOINT_URL, network, sentEmails } from '@vers/mail-resend/mocks';
import { resolveTestJWTKeyPair } from '@vers/test-utils';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import * as jose from 'jose';
import { HttpResponse, http } from 'msw';
import invariant from 'tiny-invariant';
import { createEmailJobQueue } from './email/create-email-job-queue';
import { readSessions } from './session/handlers/read-sessions';
import { seedSession } from './session/test-utils/seed-session';
import { createTestAccounts } from './test-utils/create-test-accounts';
import { openTestFile } from './test-utils/open-test-file';
import { seedUser } from './test-utils/seed-user';
import { readUser } from './user/handlers/read-user';
import { readVerification } from './verification/handlers/read-verification';

async function setupTest() {
  const clock = createFakeClock({ startMs: Date.now() });
  const reportError = mock<(error: unknown) => void>();
  const stopListener = mock(() => Promise.resolve());

  const accounts = await createTestAccounts({ clock, reportError, stopListener });

  onTestFinished(() => accounts.stop());

  return { ...accounts, clock, reportError, stopListener };
}

test('it writes a user to its file', async () => {
  const ctx = await setupTest();

  const client = ctx.createClient();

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

  const client = ctx.createClient();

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

  const client = ctx.createClient();

  await client.verification.createVerification({ target: 'wired@example.com', type: 'onboarding' });

  const verification = readVerification(ctx.file, ctx.clock, {
    input: { target: 'wired@example.com', type: 'onboarding' },
  });

  expect(verification).toStrictEqual({
    id: expect.any(String),
    target: 'wired@example.com',
    type: 'onboarding',
  });
});

test('it delivers an email that was stored while the service was down', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'accounts-service-'));

  onTestFinished(() => rm(folder, { force: true, recursive: true }));

  const path = join(folder, 'accounts.db');
  const file = openTestFile(path);

  const stopped = createEmailJobQueue({
    clock: systemClock,
    emailClient: mail.createEmailClient({ apiKey: 'test-api-key', from: 'test@example.com' }),
    file,
    logger: getLogger(['test-start-accounts']),
    onError: () => {},
    onJobFailed: () => {},
    runInTrace: (_name, run) => run(),
    templates: mail,
  });

  const jobID = stopped.send('send-welcome', {
    to: 'player@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  file.close();

  const accounts = await createTestAccounts({ path });

  onTestFinished(() => accounts.stop());

  await waitFor(() => {
    expect(sentEmails.get('player@example.com')).toStrictEqual({
      from: 'noreply@transactional.versidle.com',
      html: expect.stringContaining('123456'),
      idempotencyKey: jobID,
      plainText: expect.stringContaining('123456'),
      subject: 'Welcome to vers — verify your account',
      to: 'player@example.com',
    });
  });
});

test('it reports an email once, after its last try', async () => {
  const ctx = await setupTest();

  network.use(
    http.post(RESEND_ENDPOINT_URL, () =>
      HttpResponse.json({ message: 'down', name: 'internal_server_error' }, { status: 500 }),
    ),
  );

  await ctx.createClient().email.sendPasswordChanged({
    email: 'player@example.com',
    to: 'player@example.com',
  });

  await waitFor(() => {
    // the longest wait between two tries
    ctx.clock.advance(480_000);

    expect(ctx.reportError).toHaveBeenCalledOnce();
  });
});

test('it finishes the email in flight, then closes its file, as it stops', async () => {
  const ctx = await setupTest();

  await ctx.createClient().email.sendPasswordChanged({
    email: 'player@example.com',
    to: 'player@example.com',
  });

  await ctx.stop();

  expect(sentEmails.get('player@example.com')).toBeDefined();
  expect(() => readUser(ctx.file, { input: { id: 'anyone' } })).toThrow();
});

test('it gives an email 8 seconds to finish, whatever time a slow request takes', async () => {
  const ctx = await setupTest();

  const asked = Promise.withResolvers<void>();

  network.use(
    http.post(RESEND_ENDPOINT_URL, () => {
      asked.resolve();

      return new Promise<Response>(() => {});
    }),
  );

  ctx.stopListener.mockImplementation(async () => {
    const closed = Promise.withResolvers<void>();

    ctx.clock.schedule(closed.resolve, 5000);

    await closed.promise;
  });

  await ctx.createClient().email.sendPasswordChanged({
    email: 'player@example.com',
    to: 'player@example.com',
  });

  await asked.promise;

  const stopped = ctx.stop();

  await waitFor(() => {
    expect(ctx.stopListener).toHaveBeenCalledOnce();
  });

  ctx.clock.advance(8000);

  await expect(stopped).toResolve();
});

test('it publishes the signing key as one RS256 signature key whose id is its thumbprint', async () => {
  const ctx = await setupTest();

  const client = ctx.createClient();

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
  const client = ctx.createClient();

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

test.each([
  '/services/email/sendWelcome',
  '/services/session/createSession',
  '/services/user/createUser',
  '/services/verification/createVerification',
  '/services/qa/createUser',
])('it refuses a call to %s that no service signed', async (path) => {
  const ctx = await setupTest();
  const reply = await ctx.app.handle(new Request(`http://accounts${path}`, { method: 'POST' }));

  expect(reply.status).toBe(401);
});

test('it answers nothing at the path of the original services', async () => {
  const ctx = await setupTest();

  const reply = await ctx.app.handle(
    new Request('http://accounts/rpc/session/getSigningKeys', { method: 'POST' }),
  );

  expect(reply.status).toBe(404);
});
