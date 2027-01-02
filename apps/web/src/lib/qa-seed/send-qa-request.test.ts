import { expect, mock, test } from 'bun:test';
import * as jose from 'jose';
import type { HttpResponseResolver } from 'msw';
import { HttpResponse, http } from 'msw';
import { network } from '../../mocks/network';
import { startTestAccounts } from '../../start-test-accounts';
import { sendQARequest } from './send-qa-request';

async function setupTest() {
  const keys = await jose.generateKeyPair('Ed25519', { extractable: true });

  return {
    testAccounts: startTestAccounts({
      GAME_URL: 'http://localhost:3020',
      SIGNING_KEY: await jose.exportPKCS8(keys.privateKey),
    }),
  };
}

test('it answers 404 without forwarding when no QA token is configured', async () => {
  const ctx = await setupTest();

  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3020/services/createTestAvatar', resolver));

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/createTestAvatar', {
      body: '{}',
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    { configuredToken: undefined, testAccounts: ctx.testAccounts },
  );

  expect(response.status).toBe(404);
  expect(resolver).not.toHaveBeenCalled();
});

test('it answers 401 without forwarding a request that lacks the QA token', async () => {
  const ctx = await setupTest();

  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3020/services/createTestAvatar', resolver));

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/createTestAvatar', {
      body: '{}',
      headers: { authorization: 'Bearer placeholder-wrong-token-placeholder' },
      method: 'POST',
    }),
    {
      configuredToken: 'placeholder-qa-token-placeholder',
      testAccounts: ctx.testAccounts,
    },
  );

  expect(response.status).toBe(401);
  expect(resolver).not.toHaveBeenCalled();
});

test('it answers 404 without forwarding when the QA token holder calls an accounts procedure outside QA', async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3002/services/user/changePassword', resolver));

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/user/changePassword', {
      body: '{}',
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    { configuredToken: 'placeholder-qa-token-placeholder', testAccounts: null },
  );

  expect(response.status).toBe(404);
  expect(resolver).not.toHaveBeenCalled();
});

test("it forwards the QA token holder's getUser call to the accounts service under a token for it", async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({ json: null }));

  network.use(http.post('http://localhost:3002/services/qa/getUser', resolver));

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/qa/getUser', {
      body: JSON.stringify({ json: { email: 'qa-heron@qa.versidle.com' } }),
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    { configuredToken: 'placeholder-qa-token-placeholder', testAccounts: null },
  );

  const authorization = resolver.mock.calls[0]?.[0].request.headers.get('authorization') ?? '';

  expect(response.status).toBe(200);

  expect(jose.decodeJwt(authorization.replace('Bearer ', ''))).toStrictEqual({
    aud: 'accounts',
    exp: expect.any(Number),
    iat: expect.any(Number),
    iss: 'web',
    kind: 'service',
  });
});

test('it passes the accounts service refusal back to the QA token holder', async () => {
  network.use(
    http.post('http://localhost:3002/services/qa/getUser', () =>
      HttpResponse.json({ json: { code: 'FORBIDDEN' } }, { status: 403 }),
    ),
  );

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/qa/getUser', {
      body: JSON.stringify({ json: { email: 'ada@example.com' } }),
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    { configuredToken: 'placeholder-qa-token-placeholder', testAccounts: null },
  );

  const body: unknown = await response.json();

  expect({ body, status: response.status }).toStrictEqual({
    body: { json: { code: 'FORBIDDEN' } },
    status: 403,
  });
});

test('it answers 503 when the accounts service sends no reply', async () => {
  network.use(http.post('http://localhost:3002/services/qa/getUser', () => HttpResponse.error()));

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/qa/getUser', {
      body: '{}',
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    { configuredToken: 'placeholder-qa-token-placeholder', testAccounts: null },
  );

  expect(response.status).toBe(503);
});

test('it answers 404 to a game call when the web app has no client for the game', async () => {
  const response = await sendQARequest(
    new Request('http://app.test/api/qa/resetTestAccount', {
      body: JSON.stringify({ json: { accountID: 'user_1', keepsAvatars: true } }),
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    { configuredToken: 'placeholder-qa-token-placeholder', testAccounts: null },
  );

  expect(response.status).toBe(404);
});

test('it answers 403 without calling the game for an account outside the QA domain', async () => {
  const ctx = await setupTest();

  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(
    http.post('http://localhost:3002/services/qa/hasUser', () =>
      HttpResponse.json({ json: false }),
    ),
    http.post('http://localhost:3020/services/resetTestAccount', resolver),
  );

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/resetTestAccount', {
      body: JSON.stringify({ json: { accountID: 'player_1', keepsAvatars: false } }),
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    {
      configuredToken: 'placeholder-qa-token-placeholder',
      testAccounts: ctx.testAccounts,
    },
  );

  expect(response.status).toBe(403);
  expect(resolver).not.toHaveBeenCalled();
});

test.each([
  { body: 'not json', title: 'that is not JSON' },
  { body: JSON.stringify({ json: { keepsAvatars: true } }), title: 'that names no account' },
])('it answers 400 without calling the game to a body $title', async (row) => {
  const ctx = await setupTest();

  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3020/services/resetTestAccount', resolver));

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/resetTestAccount', {
      body: row.body,
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    {
      configuredToken: 'placeholder-qa-token-placeholder',
      testAccounts: ctx.testAccounts,
    },
  );

  expect(response.status).toBe(400);
  expect(resolver).not.toHaveBeenCalled();
});

test('it answers 503 when the game sends no reply', async () => {
  const ctx = await setupTest();

  network.use(
    http.post('http://localhost:3002/services/qa/hasUser', () => HttpResponse.json({ json: true })),
    http.post('http://localhost:3020/services/resetTestAccount', () => HttpResponse.error()),
  );

  const response = await sendQARequest(
    new Request('http://app.test/api/qa/resetTestAccount', {
      body: JSON.stringify({ json: { accountID: 'user_1', keepsAvatars: true } }),
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    {
      configuredToken: 'placeholder-qa-token-placeholder',
      testAccounts: ctx.testAccounts,
    },
  );

  expect(response.status).toBe(503);
});

test.each([
  {
    answer: { kind: 'name-taken' },
    call: 'createTestAvatar',
    input: { accountID: 'user_1', requestID: 'seed_1', name: 'Heron', way: 'trade' },
  },
  {
    answer: { avatars: 1 },
    call: 'resetTestAccount',
    input: { accountID: 'user_1', keepsAvatars: true },
  },
])('it sends a $call call for a QA user to the game and returns its answer', async (row) => {
  const ctx = await setupTest();

  const resolver = mock<(body: unknown) => void>(() => {});

  network.use(
    http.post('http://localhost:3002/services/qa/hasUser', () => HttpResponse.json({ json: true })),
    http.post(`http://localhost:3020/services/${row.call}`, async (info) => {
      const sent: unknown = await info.request.json();

      resolver(sent);

      return HttpResponse.json({ json: row.answer });
    }),
  );

  const response = await sendQARequest(
    new Request(`http://app.test/api/qa/${row.call}`, {
      body: JSON.stringify({ json: row.input }),
      headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
      method: 'POST',
    }),
    {
      configuredToken: 'placeholder-qa-token-placeholder',
      testAccounts: ctx.testAccounts,
    },
  );

  const body: unknown = await response.json();

  expect({ body, sent: resolver.mock.calls, status: response.status }).toStrictEqual({
    body: { json: row.answer },
    sent: [[{ json: row.input }]],
    status: 200,
  });
});
