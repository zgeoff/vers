import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { ROTATION_GRACE_DURATION } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { systemClock } from '@zgeoff/std';
import { makeAnswerQueue } from '@zgeoff/testing/mocks';
import * as jose from 'jose';
import invariant from 'tiny-invariant';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredSession } from '../../test-utils/read-stored-session';
import { seedUser } from '../../test-utils/seed-user';
import { SESSION_DURATION_SHORT } from '../constants';
import { seedSession } from '../test-utils/seed-session';
import { refreshTokens } from './refresh-tokens';

function setupTest() {
  return createTestAccounts();
}

test('it returns the same refresh token within the grace window', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, {
    refreshToken: 'fresh-token',
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.refreshTokens({ id: session.id, refreshToken: 'fresh-token' });

  expect(result).toStrictEqual({ accessToken: expect.toBeString(), refreshToken: 'fresh-token' });
});

test('it rotates the refresh token after the grace window and records the previous one', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const createdAt = new Date(Date.now() - SESSION_DURATION_SHORT - 1000);

  const session = seedSession(ctx, {
    createdAt,
    refreshToken: 'old-token',
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.refreshTokens({ id: session.id, refreshToken: 'old-token' });

  expect(result.refreshToken).not.toBe('old-token');

  const row = readStoredSession(ctx.file, session.id);

  expect(row?.refreshToken).toBe(result.refreshToken);
  expect(row?.previousRefreshToken).toBe('old-token');
});

test('it records a rotation window when it rotates the token', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const createdAt = new Date(Date.now() - SESSION_DURATION_SHORT - 1000);

  const session = seedSession(ctx, {
    createdAt,
    refreshToken: 'old-token',
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await client.refreshTokens({ id: session.id, refreshToken: 'old-token' });

  const row = readStoredSession(ctx.file, session.id);

  invariant(row?.rotationGraceUntil, 'rotation records a grace window on the session row');

  expect(row.rotationGraceUntil).toBeAfter(new Date());
});

test("it returns the session's current refresh token when the previous token arrives inside the window", async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, {
    previousRefreshToken: 'old-token',
    refreshToken: 'current-token',
    rotationGraceUntil: new Date(Date.now() + 60_000),
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.refreshTokens({ id: session.id, refreshToken: 'old-token' });

  expect(result).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: 'current-token',
  });

  expect(readStoredSession(ctx.file, session.id)?.refreshToken).toBe('current-token');
});

test('it revokes the session when the previous token arrives after the window', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, {
    previousRefreshToken: 'old-token',
    refreshToken: 'current-token',
    rotationGraceUntil: new Date(Date.now() - 1000),
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;
  const request = client.refreshTokens({ id: session.id, refreshToken: 'old-token' });

  await expect(request).rejects.toMatchObject({ code: 'REFRESH_TOKEN_REUSED' });

  expect(readStoredSession(ctx.file, session.id)).toBeUndefined();
});

test('it revokes the session when the previous token arrives and no window was ever recorded', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, {
    previousRefreshToken: 'old-token',
    refreshToken: 'current-token',
    rotationGraceUntil: null,
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;
  const request = client.refreshTokens({ id: session.id, refreshToken: 'old-token' });

  await expect(request).rejects.toMatchObject({ code: 'REFRESH_TOKEN_REUSED' });

  expect(readStoredSession(ctx.file, session.id)).toBeUndefined();
});

test('it answers an immediate reuse of the previous token with the current token instead of revoking the session', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const createdAt = new Date(Date.now() - SESSION_DURATION_SHORT - 1000);

  const session = seedSession(ctx, {
    createdAt,
    refreshToken: 'old-token',
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const rotated = await client.refreshTokens({ id: session.id, refreshToken: 'old-token' });
  const second = await client.refreshTokens({ id: session.id, refreshToken: 'old-token' });

  expect(second).toStrictEqual({
    accessToken: expect.toBeString(),
    refreshToken: rotated.refreshToken,
  });

  expect(readStoredSession(ctx.file, session.id)?.refreshToken).toBe(rotated.refreshToken);
});

test('it deletes the session and throws SESSION_EXPIRED for an expired session', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, {
    expiresAt: new Date(Date.now() - 1000),
    refreshToken: 'expired-token',
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.refreshTokens({ id: session.id, refreshToken: 'expired-token' }),
  ).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });

  expect(readStoredSession(ctx.file, session.id)).toBeUndefined();
});

test('it throws NOT_FOUND for a session that does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.refreshTokens({ id: 'does-not-exist', refreshToken: 'anything' }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

test('it throws NOT_FOUND when the presented refresh token does not match', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, {
    refreshToken: 'real-token',
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.refreshTokens({ id: session.id, refreshToken: 'wrong-token' }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

test('it converges two concurrent rotations on one refresh token', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const createdAt = new Date(Date.now() - SESSION_DURATION_SHORT - 1000);

  const session = seedSession(ctx, {
    createdAt,
    refreshToken: 'old-token',
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const [first, second] = await Promise.all([
    client.refreshTokens({ id: session.id, refreshToken: 'old-token' }),
    client.refreshTokens({ id: session.id, refreshToken: 'old-token' }),
  ]);

  expect(first.refreshToken).toBe(second.refreshToken);
  expect(readStoredSession(ctx.file, session.id)?.refreshToken).toBe(first.refreshToken);
});

test('it answers a concurrent rotation race with the winning token and records one rotation-grace reply', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const createdAt = new Date(Date.now() - SESSION_DURATION_SHORT - 1000);

  const session = seedSession(ctx, {
    createdAt,
    refreshToken: 'old-token',
    userID: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const [first, second] = await Promise.all([
    client.refreshTokens({ id: session.id, refreshToken: 'old-token' }),
    client.refreshTokens({ id: session.id, refreshToken: 'old-token' }),
  ]);

  const row = readStoredSession(ctx.file, session.id);

  invariant(
    typeof row?.refreshToken === 'string',
    'a session just rotated by refreshTokens carries a token',
  );

  expect(first.refreshToken).toBe(row.refreshToken);
  expect(second.refreshToken).toBe(row.refreshToken);

  const replies = await inMemoryMetrics.readCounterValue('vers.session.rotation_grace_replies');

  expect(replies).toBe(1);
});

test('it starts the grace window once the rotated tokens are signed', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const readAt = new Date();
  const signedAt = new Date(readAt.getTime() + 5000);

  const session = seedSession(ctx, {
    createdAt: new Date(readAt.getTime() - SESSION_DURATION_SHORT - 1000),
    refreshToken: 'old-token',
    userID: created.user.id,
  });

  const keyPair = await jose.generateKeyPair('RS256');

  await refreshTokens(
    ctx.file,
    {
      apiIdentifier: 'vers-test',
      clock: { ...systemClock, now: makeAnswerQueue([readAt.getTime(), signedAt.getTime()]) },
      keyID: 'key-thumbprint',
      signingKey: keyPair.privateKey,
    },
    {
      errors: {
        NOT_FOUND: () => new Error('not found'),
        REFRESH_TOKEN_REUSED: () => new Error('refresh token reused'),
        SESSION_EXPIRED: () => new Error('session expired'),
      },
      input: { id: session.id, refreshToken: 'old-token' },
    },
  );

  expect(readStoredSession(ctx.file, session.id)?.rotationGraceUntil).toStrictEqual(
    new Date(signedAt.getTime() + ROTATION_GRACE_DURATION),
  );
});
