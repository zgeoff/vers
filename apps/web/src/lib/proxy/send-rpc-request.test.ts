import { expect, mock, test } from 'bun:test';
import { createId } from '@paralleldrive/cuid2';
import { createTestAccessToken } from '@vers/mock-services';
import * as db from '@vers/mock-services/db';
import { withTraceContext } from '@vers/service-utils';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import * as jose from 'jose';
import type { HttpResponseResolver } from 'msw';
import { HttpResponse, delay, http } from 'msw';
import invariant from 'tiny-invariant';
import { SimulatedClock } from 'xstate';
import { network } from '../../mocks/network';
import { withRequestContext } from '../../test-utils/with-request-context';
import { runLogout } from '../auth/run-logout';
import { sendRPCRequest } from './send-rpc-request';

test('it rewrites the proxied path from /api/rpc/<service> to /rpc on the service origin', async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3005/rpc/getAvatars', resolver));

  await withRequestContext({}, () =>
    sendRPCRequest(
      new Request('http://app.test/api/rpc/avatar/getAvatars?foo=bar', { method: 'POST' }),
      'avatar',
    ),
  );

  expect(resolver).toHaveBeenCalledOnce();

  expect(resolver.mock.calls[0]?.[0].request.url).toBe(
    'http://localhost:3005/rpc/getAvatars?foo=bar',
  );
});

test.each([
  [
    'accounts',
    'http://app.test/api/rpc/accounts/session/createSession',
    'http://localhost:3002/rpc/session/createSession',
  ],
  [
    'accounts',
    'http://app.test/api/rpc/accounts/user/changePassword',
    'http://localhost:3002/rpc/user/changePassword',
  ],
  [
    'accounts',
    'http://app.test/api/rpc/accounts/verification/deleteVerification',
    'http://localhost:3002/rpc/verification/deleteVerification',
  ],
  [
    'accounts',
    'http://app.test/api/rpc/accounts/email/sendWelcome',
    'http://localhost:3002/rpc/email/sendWelcome',
  ],
  ['keys', 'http://app.test/api/rpc/keys/getKey', 'http://localhost:3008/rpc/getKey'],
  ['replay', 'http://app.test/api/rpc/replay/getReplay', 'http://localhost:3009/rpc/getReplay'],
] as const)(
  'it answers a browser call to the %s service with a 404 without forwarding it',
  async (service, proxiedURL, upstreamURL) => {
    const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

    network.use(http.post(upstreamURL, resolver));

    const outcome = await withRequestContext({}, () =>
      sendRPCRequest(new Request(proxiedURL, { body: '{}', method: 'POST' }), service),
    );

    expect(outcome.value.status).toBe(404);
    expect(resolver).not.toHaveBeenCalled();
  },
);

test.each(['createQAAccount', '%63reateQAAccount'])(
  'it answers a browser call to the edge-only activity procedure %s with a 404 without forwarding it',
  async (procedure) => {
    const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

    network.use(http.post('http://localhost:3006/rpc/createQAAccount', resolver));

    const outcome = await withRequestContext({}, () =>
      sendRPCRequest(
        new Request(`http://app.test/api/rpc/activity/${procedure}`, {
          body: '{}',
          headers: { authorization: 'Bearer placeholder-qa-token-placeholder' },
          method: 'POST',
        }),
        'activity',
      ),
    );

    expect(outcome.value.status).toBe(404);
    expect(resolver).not.toHaveBeenCalled();
  },
);

test('it forwards the method and body for a caller with no cookie session, minting an anonymous token', async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3005/rpc/updateAvatar', resolver));

  await withRequestContext({}, () =>
    sendRPCRequest(
      new Request('http://app.test/api/rpc/avatar/updateAvatar', {
        body: JSON.stringify({ name: 'renamed-avatar' }),
        headers: { authorization: 'Bearer forwarded-from-the-browser' },
        method: 'POST',
      }),
      'avatar',
    ),
  );

  expect(resolver).toHaveBeenCalledOnce();

  const request = resolver.mock.calls[0]?.[0].request;

  const body = await request?.text();

  const authorization = request?.headers.get('authorization') ?? '';
  const payload = jose.decodeJwt(authorization.replace('Bearer ', ''));

  expect(request?.method).toBe('POST');
  expect(payload).toMatchObject({ aud: 'service-avatar', iss: 'app-web' });
  expect(payload.sub).toBeUndefined();
  expect(body).toBe(JSON.stringify({ name: 'renamed-avatar' }));
});

test('it mints an activity call with no scope claim, so the QA seeding scope never reaches a browser call', async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3006/rpc/getCurrentActivity', resolver));

  await withRequestContext({}, () =>
    sendRPCRequest(
      new Request('http://app.test/api/rpc/activity/getCurrentActivity', { method: 'POST' }),
      'activity',
    ),
  );

  const authorization = resolver.mock.calls[0]?.[0].request.headers.get('authorization') ?? '';

  expect(jose.decodeJwt(authorization.replace('Bearer ', ''))).toStrictEqual({
    aud: 'service-activity',
    exp: expect.any(Number),
    iss: 'app-web',
  });
});

test('it forwards a bodyless GET request without a body', async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.get('http://localhost:3005/rpc/getAvatar', resolver));

  const outcome = await withRequestContext({}, () =>
    sendRPCRequest(
      new Request('http://app.test/api/rpc/avatar/getAvatar', { method: 'GET' }),
      'avatar',
    ),
  );

  expect(resolver).toHaveBeenCalledOnce();
  expect(resolver.mock.calls[0]?.[0].request.method).toBe('GET');
  expect(outcome.value.status).toBe(200);
});

test("it mints an s2s token carrying the caller's cookie userID as its subject, overriding any forwarded authorization", async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));
  const userID = createId();
  const sessionID = createId();

  await db.sessionCollection.create({ id: sessionID, userID });

  const accessToken = await createTestAccessToken(userID);

  network.use(http.get('http://localhost:3005/rpc/getAvatars', resolver));

  await withRequestContext(
    {
      cookies: {
        en_session: { accessToken, refreshToken: 'refresh', sessionID, userID },
      },
    },
    () =>
      sendRPCRequest(
        new Request('http://app.test/api/rpc/avatar/getAvatars', {
          headers: { authorization: 'Bearer stale-browser-header' },
          method: 'GET',
        }),
        'avatar',
      ),
  );

  expect(resolver).toHaveBeenCalledOnce();

  const authorization = resolver.mock.calls[0]?.[0].request.headers.get('authorization') ?? '';
  const payload = jose.decodeJwt(authorization.replace('Bearer ', ''));

  expect(payload).toMatchObject({ aud: 'service-avatar', iss: 'app-web', sub: userID });
});

test('it returns a response whose headers the server can still modify', async () => {
  network.use(
    http.get('http://localhost:3005/rpc/getAvatar', () =>
      HttpResponse.json({}, { headers: { 'x-upstream': 'kept' } }),
    ),
  );

  const outcome = await withRequestContext({}, () =>
    sendRPCRequest(
      new Request('http://app.test/api/rpc/avatar/getAvatar', { method: 'GET' }),
      'avatar',
    ),
  );

  expect(outcome.value.headers.get('x-upstream')).toBe('kept');

  expect(() => {
    outcome.value.headers.delete('x-upstream');
  }).not.toThrow();
});

test("it re-injects the traceparent from the proxy's own trace scope instead of forwarding the browser's raw header", async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.get('http://localhost:3005/rpc/getAvatar', resolver));

  await withTraceContext(
    { spanID: '00f067aa0ba902b7', traceID: '4bf92f3577b34da6a3ce929d0e0e4736' },
    () =>
      withRequestContext({}, () =>
        sendRPCRequest(
          new Request('http://app.test/api/rpc/avatar/getAvatar', {
            headers: { traceparent: '00-11111111111111111111111111111111-2222222222222222-01' },
            method: 'GET',
          }),
          'avatar',
        ),
      ),
  );

  expect(resolver.mock.calls[0]?.[0].request.headers.get('traceparent')).toBe(
    '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
  );
});

test('it answers an aborted request whose body is unreadable with a client-closed status', async () => {
  const controller = new AbortController();

  const request = new Request('http://app.test/api/rpc/avatar/updateAvatar', {
    body: JSON.stringify({ name: 'renamed-avatar' }),
    method: 'POST',
    signal: controller.signal,
  });

  await request.blob();

  controller.abort();

  const outcome = await withRequestContext({}, () => sendRPCRequest(request, 'avatar'));

  expect(outcome.value.status).toBe(499);
});

test('it rethrows a body read failure for a caller that is still connected', async () => {
  const request = new Request('http://app.test/api/rpc/avatar/updateAvatar', {
    body: JSON.stringify({ name: 'renamed-avatar' }),
    method: 'POST',
  });

  await request.blob();

  const promise = withRequestContext({}, () => sendRPCRequest(request, 'avatar'));

  await expect(promise).rejects.toBeInstanceOf(TypeError);
});

test('it resends a hung GET-declared procedure at escalating bounds and forwards the answer that lands', async () => {
  const clock = new SimulatedClock();

  let callCount = 0;

  const resolver = mock<HttpResponseResolver>(async () => {
    callCount += 1;

    if (callCount < 3) {
      await delay('infinite');
    }

    return HttpResponse.json({});
  });

  network.use(http.get('http://localhost:3005/rpc/getAvatar', resolver));

  const outcome = await withRequestContext({}, async () => {
    const pending = sendRPCRequest(
      new Request('http://app.test/api/rpc/avatar/getAvatar', { method: 'GET' }),
      'avatar',
      { clock },
    );

    await waitFor(() => {
      expect(resolver).toHaveBeenCalledTimes(1);
    });

    clock.increment(2000);

    await waitFor(() => {
      expect(resolver).toHaveBeenCalledTimes(2);
    });

    clock.increment(6000);

    return pending;
  });

  expect(outcome.value.status).toBe(200);
  expect(resolver).toHaveBeenCalledTimes(3);
});

test('it answers a hung mutation with a 503 after one attempt spanning the whole budget', async () => {
  const clock = new SimulatedClock();

  const resolver = mock<HttpResponseResolver>(async () => {
    await delay('infinite');

    return HttpResponse.json({});
  });

  network.use(http.post('http://localhost:3005/rpc/updateAvatar', resolver));

  const outcome = await withRequestContext({}, async () => {
    const pending = sendRPCRequest(
      new Request('http://app.test/api/rpc/avatar/updateAvatar', { body: '{}', method: 'POST' }),
      'avatar',
      { clock },
    );

    await waitFor(() => {
      expect(resolver).toHaveBeenCalledOnce();
    });

    clock.increment(24_000);

    return pending;
  });

  expect(outcome.value.status).toBe(503);
  expect(resolver).toHaveBeenCalledOnce();
});

test('it answers an immediate upstream transport failure with a 503 recorded under the transport reason', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  network.use(http.get('http://localhost:3005/rpc/getAvatar', () => HttpResponse.error()));

  const outcome = await withRequestContext({}, () =>
    sendRPCRequest(
      new Request('http://app.test/api/rpc/avatar/getAvatar', { method: 'GET' }),
      'avatar',
    ),
  );

  expect(outcome.value.status).toBe(503);

  const dataPoints = await inMemoryMetrics.readCounterDataPoints('vers.web.service_call_failures');

  expect(dataPoints.map((dataPoint) => dataPoint.attributes['reason'])).toStrictEqual([
    'transport',
  ]);
});

test('it answers a superseded session itself, marking the response so the caller discards its offline work', async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3005/rpc/getAvatars', resolver));

  const userID = createId();

  const accessToken = await createTestAccessToken(userID);

  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken,
          refreshToken: 'refresh-1',
          sessionID: 'session-evicted-by-a-takeover',
          userID,
        },
      },
    },
    () =>
      sendRPCRequest(
        new Request('http://app.test/api/rpc/avatar/getAvatars', { method: 'POST' }),
        'avatar',
      ),
  );

  expect(outcome.value.status).toBe(401);
  expect(outcome.value.headers.get('x-session-superseded')).toBe('1');
  expect(resolver).not.toHaveBeenCalled();

  const body: unknown = await outcome.value.json();

  expect(body).toMatchObject({
    json: { code: 'UNAUTHORIZED', data: { reason: 'missing-session' }, defined: true },
  });
});

test("it marks every later call from the superseded browser, so the worker hears it after the page's own call", async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3006/rpc/trackActivityProgress', resolver));

  const userID = createId();

  const accessToken = await createTestAccessToken(userID);

  const pageCall = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken,
          refreshToken: 'refresh-1',
          sessionID: 'session-evicted-by-a-takeover',
          userID,
        },
      },
    },
    () =>
      sendRPCRequest(
        new Request('http://app.test/api/rpc/avatar/getAvatars', { method: 'POST' }),
        'avatar',
      ),
  );

  const cookieAfterPageCall = pageCall.cookies['en_session'];

  invariant(cookieAfterPageCall !== undefined, 'the superseded answer leaves a cookie behind');

  const workerCall = await withRequestContext(
    { cookies: { en_session: cookieAfterPageCall } },
    () =>
      sendRPCRequest(
        new Request('http://app.test/api/rpc/activity/trackActivityProgress', { method: 'POST' }),
        'activity',
      ),
  );

  expect(workerCall.value.status).toBe(401);
  expect(workerCall.value.headers.get('x-session-superseded')).toBe('1');
  expect(resolver).not.toHaveBeenCalled();
});

test('it marks no takeover after a local sign-out, even when a call sent before it answers last', async () => {
  const resolver = mock<HttpResponseResolver>(() =>
    HttpResponse.json({ json: { code: 'UNAUTHORIZED', defined: false } }, { status: 401 }),
  );

  network.use(http.post('http://localhost:3006/rpc/trackActivityProgress', resolver));

  const session = await db.sessionCollection.create({});
  const accessToken = await createTestAccessToken(session.userID);

  const signedInCookie = {
    accessToken,
    refreshToken: 'refresh-1',
    sessionID: session.id,
    userID: session.userID,
  };

  const signOut = await withRequestContext(
    { cookies: { en_session: signedInCookie } },
    async () => {
      await expect(runLogout({ deleteSession: true })).rejects.toMatchObject({
        options: { href: '/' },
      });
    },
  );

  // another tab's call left before the sign-out, so it carries the old cookie and finds the row gone
  const lateTabCall = await withRequestContext({ cookies: { en_session: signedInCookie } }, () =>
    sendRPCRequest(
      new Request('http://app.test/api/rpc/avatar/getAvatars', { method: 'POST' }),
      'avatar',
    ),
  );

  const signedOutRecord = signOut.cookies['en_signed_out'];
  const cookieAfterLateCall = lateTabCall.cookies['en_session'];

  invariant(signedOutRecord !== undefined, 'the sign-out leaves its record');
  invariant(cookieAfterLateCall !== undefined, 'the late answer lands after the sign-out');

  const workerCall = await withRequestContext(
    { cookies: { en_session: cookieAfterLateCall, en_signed_out: signedOutRecord } },
    () =>
      sendRPCRequest(
        new Request('http://app.test/api/rpc/activity/trackActivityProgress', { method: 'POST' }),
        'activity',
      ),
  );

  expect(workerCall.value.headers.get('x-session-superseded')).toBeNull();
  expect(workerCall.cookies['en_session']).toBeUndefined();
});

test('it forwards a call whose session reached its own expiry, leaving the offline work alone', async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3005/rpc/getAvatars', resolver));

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
    () =>
      sendRPCRequest(
        new Request('http://app.test/api/rpc/avatar/getAvatars', { method: 'POST' }),
        'avatar',
      ),
  );

  expect(resolver).toHaveBeenCalledOnce();
  expect(outcome.value.headers.get('x-session-superseded')).toBeNull();
});

test('it sets no session-superseded header when the refresh resolves inside the window', async () => {
  const resolver = mock<HttpResponseResolver>(() => HttpResponse.json({}));

  network.use(http.post('http://localhost:3005/rpc/getAvatars', resolver));

  const session = await db.sessionCollection.create({
    previousRefreshToken: 'refresh-1',
    refreshToken: 'refresh-2',
    rotationGraceUntil: new Date(Date.now() + 60_000),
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
    () =>
      sendRPCRequest(
        new Request('http://app.test/api/rpc/avatar/getAvatars', { method: 'POST' }),
        'avatar',
      ),
  );

  expect(resolver).toHaveBeenCalledOnce();
  expect(outcome.value.headers.get('x-session-superseded')).toBeNull();
  expect(outcome.cookies['en_session']).toContainEntry(['refreshToken', 'refresh-2']);

  const refreshedSession = outcome.cookies['en_session'];

  invariant(refreshedSession !== undefined, 'the refresh sets the en_session cookie');

  const refreshedAccessToken = refreshedSession['accessToken'];

  invariant(
    typeof refreshedAccessToken === 'string',
    'a resolved refresh sets a fresh access token',
  );

  expect(jose.decodeJwt(refreshedAccessToken).exp).toBeGreaterThan(Date.now() / 1000);
});
