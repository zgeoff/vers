import { expect, onTestFinished, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import invariant from 'tiny-invariant';
import { removeSession } from '../../session/handlers/remove-session';
import { seedSession } from '../../session/test-utils/seed-session';
import { createServiceCallers } from '../../test-utils/create-service-callers';
import { readStoredSession } from '../../test-utils/read-stored-session';
import { seedUser } from '../../test-utils/seed-user';
import { buildCodeHash } from '../build-code-hash';

async function setupTest() {
  const time = { nowMs: Date.now() };

  const ctx = await createServiceCallers(() => time.nowMs);

  onTestFinished(() => ctx.stop());

  const signIn = ctx.createClient();

  const seeded = await seedUser(ctx, { resetToken: 'sent-by-email' });

  const browser = seedSession(ctx, {
    refreshToken: 'browser',
    userID: seeded.user.id,
    verified: true,
  });

  const redirectAddress = 'http://127.0.0.1:49152/signed-in';
  const verifier = 'a-secret-that-only-the-program-knows-0123456789';
  const challenge = buildCodeHash(verifier);

  const created = await ctx.web.createAppCode({
    refreshToken: 'browser',
    redirectAddress,
    challenge,
  });

  invariant(created.kind === 'code', 'the browser is signed in');

  const swap = { code: created.code, redirectAddress, verifier };

  return { ...ctx, browser, signIn, swap, time, user: seeded.user };
}

test('it signs in the app for a week, and keeps the browser signed in', async () => {
  const ctx = await setupTest();
  const answer = await ctx.web.swapAppCode(ctx.swap);

  invariant(answer.kind === 'session', 'the code is good');

  const session = answer.session;

  const token = await ctx.web.readToken({ refreshToken: session.refreshToken, use: 'play' });
  const browsers = await ctx.web.readToken({ refreshToken: 'browser', use: 'play' });

  expect({
    accountID: session.accountID,
    expiresAtMs: session.expiresAtMs,
    token: token.kind,
    browsers: browsers.kind,
  }).toStrictEqual({
    accountID: ctx.user.id,
    expiresAtMs: ctx.time.nowMs + 604_800_000,
    token: 'token',
    browsers: 'token',
  });
});

test('it leaves one app session when two programs swap their codes at once', async () => {
  const ctx = await setupTest();

  const otherVerifier = 'a-secret-that-only-the-other-program-knows-01234';

  const other = await ctx.web.createAppCode({
    refreshToken: 'browser',
    redirectAddress: ctx.swap.redirectAddress,
    challenge: buildCodeHash(otherVerifier),
  });

  invariant(other.kind === 'code', 'the browser is signed in');

  const answers = await Promise.all([
    ctx.web.swapAppCode(ctx.swap),
    ctx.web.swapAppCode({ ...ctx.swap, code: other.code, verifier: otherVerifier }),
  ]);

  const tokens = await Promise.all(
    answers.map((answer) => {
      invariant(answer.kind === 'session', 'both codes are good');

      return ctx.web.readToken({ refreshToken: answer.session.refreshToken, use: 'play' });
    }),
  );

  expect(tokens).toIncludeSameMembers([
    {
      kind: 'token',
      token: expect.any(String),
      accountID: ctx.user.id,
      expiresAtMs: expect.any(Number),
    },
    { kind: 'signed-out' },
  ]);
});

test("it keeps the app's session when the account signs in on another browser", async () => {
  const ctx = await setupTest();
  const answer = await ctx.web.swapAppCode(ctx.swap);

  invariant(answer.kind === 'session', 'the code is good');

  const other = seedSession(ctx, { userID: ctx.user.id });

  await ctx.signIn.session.verifySession({ id: other.id });

  const app = await ctx.web.readToken({
    refreshToken: answer.session.refreshToken,
    use: 'play',
  });

  const browsers = await ctx.web.readToken({ refreshToken: 'browser', use: 'play' });

  expect([app.kind, browsers.kind]).toStrictEqual(['token', 'signed-out']);
});

test('it gives the same session when the app repeats the swap', async () => {
  const ctx = await setupTest();
  const first = await ctx.web.swapAppCode(ctx.swap);

  ctx.time.nowMs += 59_999;

  const second = await ctx.web.swapAppCode(ctx.swap);

  expect(first.kind).toBe('session');
  expect(second).toStrictEqual(first);
});

test.each([
  { title: 'another secret', change: { verifier: 'x'.repeat(43) } },
  { title: 'another address', change: { redirectAddress: 'http://127.0.0.1:49153/signed-in' } },
  { title: 'another code', change: { code: 'x'.repeat(43) } },
])('it refuses $title, and leaves the browser signed in', async (row) => {
  const ctx = await setupTest();
  const answer = await ctx.web.swapAppCode({ ...ctx.swap, ...row.change });

  expect(answer).toStrictEqual({ kind: 'refused' });
  expect(readStoredSession(ctx.file, ctx.browser.id)).toStrictEqual(ctx.browser);
});

test('it takes the right secret after a wrong one', async () => {
  const ctx = await setupTest();

  await ctx.web.swapAppCode({ ...ctx.swap, verifier: 'x'.repeat(43) });

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({
    kind: 'session',
    session: {
      accountID: ctx.user.id,
      sessionID: expect.any(String),
      refreshToken: expect.any(String),
      expiresAtMs: ctx.time.nowMs + 604_800_000,
    },
  });
});

test('it refuses a code after a minute', async () => {
  const ctx = await setupTest();

  ctx.time.nowMs += 60_000;

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test('it refuses to repeat a swap after a minute', async () => {
  const ctx = await setupTest();

  await ctx.web.swapAppCode(ctx.swap);

  ctx.time.nowMs += 60_000;

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test('it refuses the code once the browser signs out', async () => {
  const ctx = await setupTest();

  removeSession(ctx.file, {
    context: { actingUserID: ctx.user.id },
    errors: { UNAUTHORIZED: () => new Error('the call names its acting user') },
    input: { id: ctx.browser.id },
  });

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test('it refuses the code once the password is reset', async () => {
  const ctx = await setupTest();

  await ctx.signIn.user.resetPassword({
    id: ctx.user.id,
    password: 'a-new-password-123',
    resetToken: 'sent-by-email',
  });

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test('it refuses the code once the password is changed in the browser that made it', async () => {
  const ctx = await setupTest();

  const signIn = ctx.createClient({ accountID: ctx.user.id, sessionID: ctx.browser.id });

  await signIn.user.changePassword({ password: 'a-new-password-123', passwordVersion: 0 });

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test("it refuses a code that the app's own session made", async () => {
  const ctx = await setupTest();

  seedSession(ctx, { kind: 'app', refreshToken: 'app', userID: ctx.user.id, verified: true });

  const created = await ctx.web.createAppCode({
    refreshToken: 'app',
    redirectAddress: ctx.swap.redirectAddress,
    challenge: buildCodeHash(ctx.swap.verifier),
  });

  invariant(created.kind === 'code', 'the app is signed in');

  const answer = await ctx.web.swapAppCode({ ...ctx.swap, code: created.code });

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test('it counts one desktop sign-in for a swap that the app repeats', async () => {
  const ctx = await setupTest();

  const inMemoryMetrics = createInMemoryMetrics();

  await ctx.web.swapAppCode(ctx.swap);
  await ctx.web.swapAppCode(ctx.swap);

  const signIns = await inMemoryMetrics.readCounterValue('vers.accounts.sign_ins');

  expect(signIns).toBe(1);
});

test('it refuses the code once another browser takes over', async () => {
  const ctx = await setupTest();

  const other = seedSession(ctx, { userID: ctx.user.id });

  await ctx.signIn.session.verifySession({ id: other.id });

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({ kind: 'refused' });
  expect(readStoredSession(ctx.file, other.id)?.verified).toBeTrue();
});

test("it refuses to repeat a swap once the app's session has ended", async () => {
  const ctx = await setupTest();
  const first = await ctx.web.swapAppCode(ctx.swap);

  invariant(first.kind === 'session', 'the code is good');

  await ctx.web.endAppSession({ refreshToken: first.session.refreshToken });

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test("it refuses to repeat a swap once the browser's session has ended", async () => {
  const ctx = await setupTest();

  await ctx.web.swapAppCode(ctx.swap);

  const other = seedSession(ctx, { userID: ctx.user.id });

  await ctx.signIn.session.verifySession({ id: other.id });

  const answer = await ctx.web.swapAppCode(ctx.swap);

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test.each([
  'http://localhost:49152/signed-in',
  'http://example.com:80/signed-in',
  'https://127.0.0.1:49152/signed-in',
  'http://127.0.0.1:49152@example.com/signed-in',
  'http://127.0.0.1:65536/signed-in',
])('it makes no code that returns to %s', async (redirectAddress) => {
  const ctx = await setupTest();

  const challenge = buildCodeHash('secret');

  await expect(
    ctx.web.createAppCode({ refreshToken: 'browser', redirectAddress, challenge }),
  ).rejects.toThrow('accounts refused createAppCode (400)');
});
