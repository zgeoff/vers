import { expect, onTestFinished, setSystemTime, test } from 'bun:test';
import { createPublicKey, verify } from 'node:crypto';
import type { AccountsContract } from '@vers/accounts-contract';
import { verifyCaller } from '@vers/caller';
import { writeYes } from '@vers/ledger-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import invariant from 'tiny-invariant';
import { seedSession } from '../session/test-utils/seed-session';
import { createServiceCallers } from '../test-utils/create-service-callers';
import { readStoredSession } from '../test-utils/read-stored-session';
import { seedUser } from '../test-utils/seed-user';

async function setupTest() {
  const startMs = Date.now();
  const time = { nowMs: startMs };

  const ctx = await createServiceCallers(() => time.nowMs);

  onTestFinished(() => ctx.stop());

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const original = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token });

  return { ...ctx, original, startMs, time };
}

test.each([
  { use: 'play', lastsMs: 300_000 },
  { use: 'createSignInNumber', lastsMs: 60_000 },
  { use: 'takeDevice', lastsMs: 60_000 },
  { use: 'leaveDevice', lastsMs: 60_000 },
  { use: 'deleteAvatar', lastsMs: 60_000 },
] as const)('it gives a signed-in player a token for $use', async (row) => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  const session = seedSession(ctx, {
    refreshToken: 'current',
    userID: seeded.user.id,
    verified: true,
  });

  const answer = await ctx.web.readToken({ refreshToken: 'current', use: row.use });

  invariant(answer.kind === 'token', 'the player is signed in');

  const request = new Request('http://game', {
    headers: { authorization: `Bearer ${answer.token}` },
  });

  const caller = await verifyCaller(request, {
    publicKeys: ctx.publicKeys,
    to: 'game',
    nowMs: ctx.startMs,
  });

  expect({ caller, accountID: answer.accountID, expiresAtMs: answer.expiresAtMs }).toStrictEqual({
    caller: {
      kind: 'player',
      accountID: seeded.user.id,
      sessionID: session.id,
      use: row.use,
    },
    accountID: seeded.user.id,
    expiresAtMs: Math.floor(ctx.startMs / 1000) * 1000 + row.lastsMs,
  });
});

test('it takes the last refresh token within its grace', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  seedSession(ctx, {
    previousRefreshToken: 'last',
    refreshToken: 'current',
    rotationGraceUntil: new Date(ctx.startMs + 1),
    userID: seeded.user.id,
    verified: true,
  });

  const answer = await ctx.web.readToken({ refreshToken: 'last', use: 'play' });

  expect(answer.kind).toBe('token');
});

test('it answers signed-out for a refresh token past its grace, and keeps the session', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  const session = seedSession(ctx, {
    previousRefreshToken: 'last',
    refreshToken: 'current',
    rotationGraceUntil: new Date(ctx.startMs),
    userID: seeded.user.id,
    verified: true,
  });

  const answer = await ctx.web.readToken({ refreshToken: 'last', use: 'play' });

  expect(answer).toStrictEqual({ kind: 'signed-out' });
  expect(readStoredSession(ctx.file, session.id)).toStrictEqual(session);
});

test.each([
  { title: 'that waits for its code', state: { verified: false } },
  { title: 'with another refresh token', state: { refreshToken: 'other', verified: true } },
])('it gives no token for a session $title', async (row) => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  seedSession(ctx, { refreshToken: 'current', userID: seeded.user.id, ...row.state });

  const answer = await ctx.web.readToken({ refreshToken: 'current', use: 'play' });

  expect(answer).toStrictEqual({ kind: 'signed-out' });
});

test('it gives no token from the millisecond that the session ends', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  seedSession(ctx, {
    expiresAt: new Date(ctx.startMs),
    refreshToken: 'current',
    userID: seeded.user.id,
    verified: true,
  });

  const answer = await ctx.web.readToken({ refreshToken: 'current', use: 'play' });

  expect(answer).toStrictEqual({ kind: 'signed-out' });
});

test('it signs no yes for a session that has ended', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  seedSession(ctx, {
    expiresAt: new Date(ctx.startMs),
    refreshToken: 'current',
    userID: seeded.user.id,
    verified: true,
  });

  const answer = await ctx.web.signYes({
    refreshToken: 'current',
    by: 'avatar',
    feature: 'shop',
    key: 'one',
    moves: [{ kind: 'release', holdID: 'hold' }],
  });

  expect(answer).toStrictEqual({ kind: 'signed-out' });
});

test.each(['by', 'feature', 'key'])('it refuses a yes whose %s is no whole text', async (field) => {
  const ctx = await setupTest();

  const sale = {
    refreshToken: 'current',
    by: 'avatar',
    feature: 'shop',
    key: 'one',
    moves: [{ kind: 'release' as const, holdID: 'hold' }],
  };

  await expect(ctx.web.signYes({ ...sale, [field]: '\u{D800}' })).rejects.toThrow(
    'accounts refused signYes (400)',
  );
});

test("it signs a yes over the session's account and exactly those moves", async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  seedSession(ctx, { refreshToken: 'current', userID: seeded.user.id, verified: true });

  const sale = {
    by: 'avatar',
    feature: 'shop',
    key: 'shop-12',
    moves: [
      {
        kind: 'burn' as const,
        from: { kind: 'avatar' as const, avatarID: 'avatar' },
        goods: { items: ['sword'], counts: [{ name: 'gold', amount: 5 }] },
      },
    ],
  };

  const answer = await ctx.web.signYes({ refreshToken: 'current', ...sale });

  invariant(answer.kind === 'signed', 'the player is signed in');

  const untilMs = ctx.startMs + 300_000;
  const text = writeYes({ accountID: seeded.user.id, ...sale, untilMs });
  const key = createPublicKey(ctx.publicKeys.yeses.join(''));
  const signature = Buffer.from(answer.consent.signature, 'base64url');

  expect({
    by: answer.consent.by,
    untilMs: answer.consent.untilMs,
    isSigned: verify(null, Buffer.from(text), key, signature),
  }).toStrictEqual({ by: 'avatar', untilMs, isSigned: true });
});

test.each([
  { title: 'waits for its code', state: { verified: false } },
  { title: 'expired', state: { expiresAt: new Date(0), verified: true } },
])('it tells the game that a session has ended when it $title', async (row) => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  const session = seedSession(ctx, { userID: seeded.user.id, ...row.state });

  const answer = await ctx.game.readSession({
    accountID: seeded.user.id,
    sessionID: session.id,
  });

  expect(answer).toStrictEqual({ kind: 'ended' });
});

test.each([
  { email: 'heron@qa.versidle.com', isQA: true },
  { email: 'heron@versidle.com', isQA: false },
  { email: 'heron@not-qa.versidle.com', isQA: false },
])('it tells the game that a session of $email is live', async (row) => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx, { email: row.email });

  const session = seedSession(ctx, { userID: seeded.user.id, verified: true });

  const answer = await ctx.game.readSession({
    accountID: seeded.user.id,
    sessionID: session.id,
  });

  expect(answer).toStrictEqual({ kind: 'live', isQA: row.isQA });
});

test("it tells the game that another account's session has ended", async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  const session = seedSession(ctx, { userID: seeded.user.id, verified: true });

  const answer = await ctx.game.readSession({ accountID: 'another', sessionID: session.id });

  expect(answer).toStrictEqual({ kind: 'ended' });
});

test('it answers the web server for the player whose session it opened', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  const session = seedSession(ctx, { userID: seeded.user.id, verified: true });

  const client = await ctx.createSignInClient('web', {
    accountID: seeded.user.id,
    sessionID: session.id,
  });

  const changed = await client.user.changePassword({
    password: 'quiet-harbour-41',
    passwordVersion: 0,
  });

  expect(changed).toStrictEqual({ updatedID: seeded.user.id });
});

test('it answers a signed-in call for nobody with the typed refusal', async () => {
  const ctx = await setupTest();
  const client = await ctx.createSignInClient('web');

  await expect(client.user.getCurrentUser({})).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
    defined: true,
  });
});

test('it refuses the game every original call', async () => {
  const ctx = await setupTest();
  const client = await ctx.createSignInClient('game');

  const answers = await Promise.allSettled([
    client.email.sendPasswordChanged({ email: 'ada@example.com', to: 'ada@example.com' }),
    client.qa.hasUser({ id: 'user' }),
    client.session.getSigningKeys({}),
    client.user.getUser({ id: 'user' }),
    client.verification.getVerification({ target: 'ada@example.com', type: '2fa' }),
  ]);

  const refused = {
    status: 'rejected' as const,
    reason: expect.objectContaining({ code: 'FORBIDDEN', defined: false }),
  };

  expect(answers).toStrictEqual([refused, refused, refused, refused, refused]);
});

test('it answers the web server for an account that it has opened no session for', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  const client = await ctx.createSignInClient('web', {
    accountID: seeded.user.id,
    sessionID: null,
  });

  const user = await client.user.getCurrentUser({});

  expect(user?.id).toBe(seeded.user.id);
});

test("it answers the web server's QA calls", async () => {
  const ctx = await setupTest();
  const client = await ctx.createSignInClient('web');
  const isHeld = await client.qa.hasUser({ id: 'nobody' });

  expect(isHeld).toBeFalse();
});

test('it refuses the web server the one call that is for the game', async () => {
  const ctx = await setupTest();

  await expect(ctx.web.readSession({ accountID: 'ada', sessionID: 'first' })).rejects.toThrow(
    'accounts refused readSession (403)',
  );
});

test('it refuses the game every call that is for the web server', async () => {
  const ctx = await setupTest();

  const redirectAddress = 'http://127.0.0.1:49152/signed-in';

  const answers = await Promise.allSettled([
    ctx.game.readToken({ refreshToken: 'current', use: 'play' }),
    ctx.game.signYes({
      refreshToken: 'current',
      by: 'avatar',
      feature: 'shop',
      key: 'one',
      moves: [{ kind: 'release', holdID: 'hold' }],
    }),
    ctx.game.createAppCode({
      refreshToken: 'current',
      redirectAddress,
      challenge: 'x'.repeat(43),
    }),
    ctx.game.swapAppCode({
      code: 'x'.repeat(43),
      redirectAddress,
      verifier: 'x'.repeat(43),
    }),
  ]);

  expect(answers).toMatchObject([
    { reason: { message: 'accounts refused readToken (403)' } },
    { reason: { message: 'accounts refused signYes (403)' } },
    { reason: { message: 'accounts refused createAppCode (403)' } },
    { reason: { message: 'accounts refused swapAppCode (403)' } },
  ]);
});

test("it refuses a service that signs with another one's key", async () => {
  const ctx = await setupTest();

  await expect(ctx.stranger.readToken({ refreshToken: 'current', use: 'play' })).rejects.toThrow(
    'accounts refused readToken (401)',
  );
});

test('it leaves one session when two browsers confirm a takeover at once', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  const expiresAt = new Date(ctx.startMs + 3_600_000);

  const first = seedSession(ctx, { expiresAt, userID: seeded.user.id });
  const second = seedSession(ctx, { expiresAt, userID: seeded.user.id });

  const results = await Promise.allSettled([
    ctx.original.session.verifySession({ id: first.id }),
    ctx.original.session.verifySession({ id: second.id }),
  ]);

  const signedIn = results.filter((result) => result.status === 'fulfilled');

  const answers = await Promise.all(
    signedIn.map((result) =>
      ctx.web.readToken({ refreshToken: result.value.refreshToken, use: 'play' }),
    ),
  );

  const sessions = [first, second].map((session) => readStoredSession(ctx.file, session.id));

  expect(answers.filter((answer) => answer.kind === 'token')).toHaveLength(1);
  expect(sessions.filter((session) => session !== undefined)).toHaveLength(1);
});

test('it signs out a browser that another one replaced in the same second', async () => {
  const ctx = await setupTest();
  const seeded = await seedUser(ctx);

  // jose reads the time itself
  setSystemTime(new Date(ctx.startMs));

  onTestFinished(() => {
    setSystemTime();
  });

  const expiresAt = new Date(ctx.startMs + 3_600_000);

  const first = seedSession(ctx, { expiresAt, userID: seeded.user.id });

  const replaced = await ctx.original.session.verifySession({ id: first.id });

  const second = seedSession(ctx, { expiresAt, userID: seeded.user.id });

  await ctx.original.session.verifySession({ id: second.id });

  const answer = await ctx.web.readToken({ refreshToken: replaced.refreshToken, use: 'play' });

  expect(answer).toStrictEqual({ kind: 'signed-out' });
});
