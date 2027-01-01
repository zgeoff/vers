import { expect, test } from 'bun:test';
import { createId } from '@paralleldrive/cuid2';
import { accountsContract } from '@vers/accounts-contract';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import { createTestAccessToken, resolveSessionContext } from '@vers/mock-services';
import * as db from '@vers/mock-services/db';
import * as jose from 'jose';
import { network } from '../../mocks/network';
import { withRequestContext } from '../../test-utils/with-request-context';
import { loadSessionActor } from './load-session-actor';
import { SERVICE_URLS } from './service-urls';

test('it signs out with no network call when there is no cookie session', async () => {
  const outcome = await withRequestContext({}, () => loadSessionActor());

  expect(outcome.value).toStrictEqual({ kind: 'signed-out' });
});

test('it returns the cookie userID unchanged for a fresh access token whose session still exists', async () => {
  const session = await db.sessionCollection.create({});
  const accessToken = await createTestAccessToken(session.userID);

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({
    kind: 'actor',
    sessionID: session.id,
    userID: session.userID,
  });

  expect(outcome.cookies['en_session']).toContainEntry(['accessToken', accessToken]);
});

test('it signs out and clears the cookie for an access token whose signature does not verify', async () => {
  const session = await db.sessionCollection.create({});
  const accessToken = await createTestAccessToken(session.userID);

  const [header, payload, signature] = accessToken.split('.');

  // one character deep inside the signature is flipped, never a trailing one whose low bits the
  // base64url decoder discards
  const flipped = signature?.[5] === 'A' ? 'B' : 'A';
  const tampered = `${header}.${payload}.${signature?.slice(0, 5)}${flipped}${signature?.slice(6)}`;

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken: tampered,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'signed-out' });
  expect(outcome.cookies['en_session']).toBeUndefined();
});

test('it signs out for an access token signed by a key the accounts service never published', async () => {
  const session = await db.sessionCollection.create({});
  const foreignKeyPair = await jose.generateKeyPair('EdDSA');

  const foreignToken = await new jose.SignJWT({})
    .setProtectedHeader({ alg: 'EdDSA', kid: 'never-published' })
    .setSubject(session.userID)
    .setExpirationTime('15m')
    .sign(foreignKeyPair.privateKey);

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken: foreignToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'signed-out' });
  expect(outcome.cookies['en_session']).toBeUndefined();
});

test('it signs out for a valid access token whose subject is not the cookie user', async () => {
  const session = await db.sessionCollection.create({});
  const accessToken = await createTestAccessToken(createId());

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'signed-out' });
  expect(outcome.cookies['en_session']).toBeUndefined();
});

test('it signs out for an expired access token whose subject is not the cookie user instead of refreshing', async () => {
  const session = await db.sessionCollection.create({ refreshToken: 'refresh-1' });
  const staleForeignToken = await createTestAccessToken(createId(), '-1s');

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken: staleForeignToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'signed-out' });
  expect(outcome.cookies['en_session']).toBeUndefined();
});

test('it reports superseded for a fresh access token whose session row is gone', async () => {
  const userID = createId();

  const accessToken = await createTestAccessToken(userID);

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken,
          refreshToken: 'refresh-1',
          sessionID: 'evicted-session',
          userID,
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'superseded' });
  expect(outcome.cookies['en_session']).toStrictEqual({ supersededSessionID: 'evicted-session' });
});

test('it reports superseded with no network call for a cookie that holds only the takeover marker', async () => {
  const mockSession = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: resolveSessionContext,
  }).session;

  let callCount = 0;

  network.use(
    mockSession.getSession.handler(() => {
      callCount += 1;

      return null;
    }),
  );

  const outcome = await withRequestContext(
    { cookies: { en_session: { supersededSessionID: 'evicted-session' } } },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'superseded' });
  expect(outcome.cookies['en_session']).toStrictEqual({ supersededSessionID: 'evicted-session' });
  expect(callCount).toBe(0);
});

test('it signs out and drops the marker when this browser signed the same session out itself', async () => {
  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: { supersededSessionID: 'session-signed-out-here' },
        en_signed_out: { sessionID: 'session-signed-out-here' },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'signed-out' });
  expect(outcome.cookies['en_session']).toBeUndefined();
});

test('it signs out, marking no takeover, for a deleted session this browser signed out itself', async () => {
  const userID = createId();

  const accessToken = await createTestAccessToken(userID);

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken,
          refreshToken: 'refresh-1',
          sessionID: 'session-signed-out-here',
          userID,
        },
        en_signed_out: { sessionID: 'session-signed-out-here' },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'signed-out' });
  expect(outcome.cookies['en_session']).toBeUndefined();
});

test('it still reports the takeover when the sign-out record names an earlier session', async () => {
  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: { supersededSessionID: 'session-taken-over' },
        en_signed_out: { sessionID: 'session-signed-out-before' },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'superseded' });
});

test('it hits getSession at most once per request for a fresh access token', async () => {
  const session = await db.sessionCollection.create({});
  const accessToken = await createTestAccessToken(session.userID);

  const mockSession = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: resolveSessionContext,
  }).session;

  let callCount = 0;

  network.use(
    mockSession.getSession.handler(() => {
      callCount += 1;

      return session;
    }),
  );

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => Promise.all([loadSessionActor(), loadSessionActor()]),
  );

  const actor = { kind: 'actor', sessionID: session.id, userID: session.userID } as const;

  expect(outcome.value).toStrictEqual([actor, actor]);
  expect(callCount).toBe(1);
});

test('it fails the call and keeps the cookie when the session cannot be confirmed', async () => {
  const session = await db.sessionCollection.create({});
  const accessToken = await createTestAccessToken(session.userID);

  const mockSession = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: resolveSessionContext,
  }).session;

  network.use(
    mockSession.getSession.handler(() => {
      throw new Error('accounts service unreachable');
    }),
  );

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor().catch((error: unknown) => error),
  );

  expect(outcome.value).toBeInstanceOf(Error);
  expect(outcome.cookies['en_session']).toContainEntry(['sessionID', session.id]);
});

test('it refreshes a stale access token once, updates the cookie, and returns the acting user', async () => {
  const session = await db.sessionCollection.create({ refreshToken: 'refresh-1' });
  const staleAccessToken = await createTestAccessToken(session.userID, '-1s');

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken: staleAccessToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({
    kind: 'actor',
    sessionID: session.id,
    userID: session.userID,
  });

  expect(outcome.cookies['en_session']).not.toContainEntry(['accessToken', staleAccessToken]);
  expect(outcome.cookies['en_session']).not.toContainEntry(['refreshToken', 'refresh-1']);
});

test('it reports superseded when the refresh finds no row to rotate', async () => {
  const staleAccessToken = await createTestAccessToken('some-user', '-1s');

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken: staleAccessToken,
          refreshToken: 'refresh-1',
          sessionID: 'session-with-no-matching-row',
          userID: 'some-user',
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'superseded' });

  expect(outcome.cookies['en_session']).toStrictEqual({
    supersededSessionID: 'session-with-no-matching-row',
  });
});

test('it signs out without superseding when the session reached its own expiry', async () => {
  const session = await db.sessionCollection.create({
    expiresAt: new Date(Date.now() - 1000),
    refreshToken: 'refresh-1',
  });

  const staleAccessToken = await createTestAccessToken(session.userID, '-1s');

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken: staleAccessToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor(),
  );

  expect(outcome.value).toStrictEqual({ kind: 'signed-out' });
  expect(outcome.cookies['en_session']).toBeUndefined();
});

test('it fails the call and keeps the cookie when the refresh errors without a verdict on the session', async () => {
  const session = await db.sessionCollection.create({ refreshToken: 'refresh-1' });
  const staleAccessToken = await createTestAccessToken(session.userID, '-1s');

  const mockSession = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: resolveSessionContext,
  }).session;

  network.use(
    mockSession.refreshTokens.handler(() => {
      throw new Error('accounts service unreachable');
    }),
  );

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken: staleAccessToken,
          refreshToken: 'refresh-1',
          sessionID: session.id,
          userID: session.userID,
        },
      },
    },
    () => loadSessionActor().catch((error: unknown) => error),
  );

  expect(outcome.value).toBeInstanceOf(Error);
  expect(outcome.cookies['en_session']).toContainEntry(['sessionID', session.id]);
});

test('it single-flights concurrent refreshes for the same session', async () => {
  const session = await db.sessionCollection.create({ refreshToken: 'refresh-1' });
  const staleAccessToken = await createTestAccessToken(session.userID, '-1s');

  const cookies = {
    en_session: {
      accessToken: staleAccessToken,
      refreshToken: 'refresh-1',
      sessionID: session.id,
      userID: session.userID,
    },
  };

  const outcome = await withRequestContext({ cookies }, () =>
    Promise.all([loadSessionActor(), loadSessionActor()]),
  );

  const actor = { kind: 'actor', sessionID: session.id, userID: session.userID } as const;

  expect(outcome.value).toStrictEqual([actor, actor]);

  // if the two calls raced instead of sharing one refresh, the mock service's reuse detection
  // would revoke the session on the second rotation
  expect(db.sessionCollection.findFirst((query) => query.where({ id: session.id }))).toMatchObject({
    previousRefreshToken: 'refresh-1',
  });
});
