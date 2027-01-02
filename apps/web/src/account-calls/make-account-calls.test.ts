import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { HttpResponse, http } from 'msw';
import {
  AUTH_SESSION_DEFAULT_TTL_SECONDS,
  readAuthSessionConfig,
} from '../lib/auth/read-auth-session-config';
import { SERVICE_URLS } from '../lib/rpc/service-urls';
import { network } from '../mocks/network';
import { readRequestSession } from '../server/read-request-session';
import { createTestPlayerAccounts } from '../test-utils/create-test-player-accounts';
import { sealSessionCookie } from '../test-utils/seal-session-cookie';
import { makeAccountCalls } from './make-account-calls';

async function setupTest() {
  const accounts = await createTestPlayerAccounts();
  const sealed = await sealSessionCookie({ refreshToken: 'browser-token' });

  const handle = makeAccountCalls({
    accounts,
    address: 'https://vers.test',
    readCookieToken: async (request) => {
      const config = readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS);

      const session = await readRequestSession(request, config);

      return session.refreshToken;
    },
  });

  const sent: Array<unknown> = [];

  return {
    sent,
    page: { cookie: `en_session=${sealed}`, origin: 'https://vers.test' },
    cookie: `en_session=${sealed}`,
    answer: (call: string, reply: object) => {
      network.use(
        http.post(`${SERVICE_URLS.accounts}/services/${call}`, async (info) => {
          const body: unknown = await info.request.json();

          sent.push(body);

          return HttpResponse.json({ json: reply });
        }),
      );
    },
    send: (path: string, init: RequestInit = {}) =>
      handle(new Request(`https://vers.test${path}`, { method: 'POST', ...init }), () =>
        Promise.resolve(new Response('the page')),
      ),
  };
}

test('it gives a signed-in browser a token, and touches no cookie', async () => {
  const ctx = await setupTest();

  const token = { kind: 'token', token: 'signed', accountID: 'account', expiresAtMs: 5 };

  ctx.answer('readToken', token);

  const response = await ctx.send('/api/accounts/readToken?use=takeDevice', { headers: ctx.page });
  const body: unknown = await response.json();

  expect({
    status: response.status,
    body,
    cache: response.headers.get('cache-control'),
    cookies: response.headers.getSetCookie(),
    sent: ctx.sent,
  }).toStrictEqual({
    status: 200,
    body: token,
    cache: 'no-store',
    cookies: [],
    sent: [{ json: { refreshToken: 'browser-token', use: 'takeDevice' } }],
  });
});

test('it signs a yes for the session in the cookie, whatever session the body names', async () => {
  const ctx = await setupTest();

  const signed = { kind: 'signed', consent: { by: 'ada', untilMs: 5, signature: 'signed' } };

  const yes = {
    by: 'ada',
    feature: 'market',
    key: 'sale-1',
    moves: [{ kind: 'release', holdID: 'hold' }],
  };

  ctx.answer('signYes', signed);

  const response = await ctx.send('/api/accounts/signYes', {
    headers: ctx.page,
    body: JSON.stringify({ ...yes, refreshToken: 'someone-else' }),
  });

  const body: unknown = await response.json();

  expect({ status: response.status, body, sent: ctx.sent }).toStrictEqual({
    status: 200,
    body: signed,
    sent: [{ json: { ...yes, refreshToken: 'browser-token' } }],
  });
});

test('it gives the desktop app a token for the session in its header, with no origin', async () => {
  const ctx = await setupTest();

  const token = { kind: 'token', token: 'signed', accountID: 'account', expiresAtMs: 5 };

  ctx.answer('readToken', token);

  const response = await ctx.send('/api/accounts/readToken?use=play', {
    headers: { authorization: 'Bearer app-token' },
  });

  const body: unknown = await response.json();

  expect({ status: response.status, body, sent: ctx.sent }).toStrictEqual({
    status: 200,
    body: token,
    sent: [{ json: { refreshToken: 'app-token', use: 'play' } }],
  });
});

test('it swaps the app code with no session and no origin', async () => {
  const ctx = await setupTest();

  const session = { accountID: 'a', sessionID: 's', refreshToken: 'app-token', expiresAtMs: 5 };

  const swap = {
    code: 'c'.repeat(43),
    redirectAddress: 'http://127.0.0.1:4000/back',
    verifier: 'v'.repeat(43),
  };

  ctx.answer('swapAppCode', { kind: 'session', session });

  const response = await ctx.send('/api/accounts/swapAppCode', { body: JSON.stringify(swap) });
  const body: unknown = await response.json();

  expect({
    status: response.status,
    body,
    cache: response.headers.get('cache-control'),
    sent: ctx.sent,
  }).toStrictEqual({
    status: 200,
    body: { kind: 'session', session },
    cache: 'no-store',
    sent: [{ json: swap }],
  });
});

test.each([
  ['/api/accounts/readToken?use=play', 'https://other.test'],
  ['/api/accounts/readToken?use=play', 'null'],
  ['/api/accounts/signYes', 'https://vers.test.other.test'],
  ['/api/accounts/signYes', 'http://vers.test'],
])('it refuses %s with a cookie from %s, and counts it', async (path, origin) => {
  const ctx = await setupTest();

  const inMemoryMetrics = createInMemoryMetrics();

  const response = await ctx.send(path, { headers: { cookie: ctx.cookie, origin } });
  const refused = await inMemoryMetrics.readCounterValue('vers.web.refused_origins');

  expect([response.status, refused]).toStrictEqual([403, 1]);
});

test('it refuses a cookie with no origin, even beside the app header', async () => {
  const ctx = await setupTest();

  const response = await ctx.send('/api/accounts/readToken?use=play', {
    headers: { cookie: ctx.cookie, authorization: 'Bearer app-token' },
  });

  expect(response.status).toBe(403);
});

test("it ends the session in the app's header, with no origin", async () => {
  const ctx = await setupTest();

  ctx.answer('endAppSession', { kind: 'ended' });

  const response = await ctx.send('/api/accounts/endAppSession', {
    headers: { authorization: 'Bearer app-token' },
  });

  const body: unknown = await response.json();

  expect({ status: response.status, body, sent: ctx.sent }).toStrictEqual({
    status: 200,
    body: { kind: 'ended' },
    sent: [{ json: { refreshToken: 'app-token' } }],
  });
});

test("it refuses to end the app's session for a page, and counts it", async () => {
  const ctx = await setupTest();

  const inMemoryMetrics = createInMemoryMetrics();

  const response = await ctx.send('/api/accounts/endAppSession', {
    headers: { ...ctx.page, authorization: 'Bearer app-token' },
  });

  const refused = await inMemoryMetrics.readCounterValue('vers.web.refused_origins');

  expect([response.status, refused]).toStrictEqual([403, 1]);
});

test("it answers 400 to an end of the app's session that names none", async () => {
  const ctx = await setupTest();
  const response = await ctx.send('/api/accounts/endAppSession');

  expect(response.status).toBe(400);
});

test('it ignores the app header when the page sends its cookie', async () => {
  const ctx = await setupTest();

  const response = await ctx.send('/api/accounts/readToken?use=play', {
    headers: { ...ctx.page, cookie: 'en_session=forged', authorization: 'Bearer app-token' },
  });

  const body: unknown = await response.json();

  expect([response.status, body]).toStrictEqual([200, { kind: 'signed-out' }]);
});

test.each([
  ['/api/accounts/readToken?use=play', {}],
  ['/api/accounts/signYes', { body: '{}' }],
])('it answers signed-out to %s with no session', async (path, init) => {
  const ctx = await setupTest();
  const response = await ctx.send(path, init);
  const body: unknown = await response.json();

  expect([response.status, body]).toStrictEqual([200, { kind: 'signed-out' }]);
});

test.each([
  ['/api/accounts/readToken', {}],
  ['/api/accounts/readToken?use=everything', {}],
  ['/api/accounts/signYes', { body: '{' }],
  ['/api/accounts/signYes', { body: '{"by":"ada","feature":"market","key":"one","moves":"all"}' }],
  ['/api/accounts/swapAppCode', { body: '{"code":"short"}' }],
])('it answers 400 to %s with %j', async (path, init) => {
  const ctx = await setupTest();
  const response = await ctx.send(path, { headers: ctx.page, ...init });

  expect(response.status).toBe(400);
});

test.each([
  ['/api/accounts/readToken?use=play', 1],
  ['/api/accounts/signYes', 128 * 1024 + 1],
  ['/api/accounts/swapAppCode', 4 * 1024 + 1],
])('it answers 413 to %s with a body of %i bytes', async (path, length) => {
  const ctx = await setupTest();
  const response = await ctx.send(path, { headers: ctx.page, body: 'a'.repeat(length) });

  expect(response.status).toBe(413);
});

test('it answers 503 when the accounts service sends no reply', async () => {
  const ctx = await setupTest();

  network.use(http.post(`${SERVICE_URLS.accounts}/services/readToken`, () => HttpResponse.error()));

  const response = await ctx.send('/api/accounts/readToken?use=play', { headers: ctx.page });

  expect([response.status, response.headers.get('cache-control')]).toStrictEqual([503, 'no-store']);
});

test.each([
  ['/api/accounts/readToken?use=play', 'GET', 405],
  ['/api/accounts/createAppCode', 'POST', 404],
  ['/api/accounts/readSession', 'POST', 404],
])('it answers %s by %s with %i', async (path, method, status) => {
  const ctx = await setupTest();
  const response = await ctx.send(path, { method, headers: ctx.page });

  expect(response.status).toBe(status);
});

test('it leaves every other path to the next handler', async () => {
  const ctx = await setupTest();
  const response = await ctx.send('/api/accountsX');

  await expect(response.text()).resolves.toBe('the page');
});
