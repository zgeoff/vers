import { expect, onTestFinished, test } from 'bun:test';
import { makeForwarder, makeForwardingMiddleware } from './make-forwarder';

function setupTest() {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) =>
      Response.json(
        {
          path: new URL(request.url).pathname,
          query: new URL(request.url).search,
          cookie: request.headers.get('cookie'),
          token: request.headers.get('authorization'),
          app: request.headers.get('x-vers-app'),
          hops: ['keep-alive', 'proxy-authorization', 'te', 'upgrade', 'x-hop'].map((name) =>
            request.headers.get(name),
          ),
          body: await request.text(),
        },
        { status: 201 },
      ),
  });

  onTestFinished(() => server.stop(true));

  const url = server.url.origin;

  return {
    url,
    next: () => Promise.resolve(new Response('live')),
    forward: makeForwarder({ game: url, features: url }, { now: () => 0 }, fetch),
  };
}

test.each(['game', 'features'])('it forwards only player calls to %s', async (service) => {
  const ctx = setupTest();

  const response = await ctx.forward(
    new Request(`http://localhost/api/${service}/one/two?q=3`, {
      body: 'test',
      method: 'POST',
      headers: { cookie: 'session=test', authorization: 'Bearer test' },
    }),
    'address',
  );

  expect([response.status, await response.json()]).toStrictEqual([
    201,
    {
      path: '/players/one/two',
      query: '?q=3',
      cookie: null,
      token: 'Bearer test',
      app: null,
      hops: [null, null, null, null, null],
      body: 'test',
    },
  ]);
});

test('it drops the headers of the browser connection, and keeps the rest', async () => {
  const ctx = setupTest();

  const response = await ctx.forward(
    new Request('http://localhost/api/game/deliver', {
      body: 'test',
      method: 'POST',
      headers: {
        authorization: 'Bearer test',
        connection: 'keep-alive, x-hop',
        'keep-alive': 'timeout=5',
        'proxy-authorization': 'Basic test',
        te: 'trailers',
        upgrade: 'h2c',
        'x-hop': 'test',
        'x-vers-app': '8',
      },
    }),
    'address',
  );

  expect([response.status, await response.json()]).toStrictEqual([
    201,
    {
      path: '/players/deliver',
      query: '',
      cookie: null,
      token: 'Bearer test',
      app: '8',
      hops: [null, null, null, null, null],
      body: 'test',
    },
  ]);
});

test.each(['accounts', 'keys', 'replay', 'services'])('it never proxies %s', async (service) => {
  const ctx = setupTest();

  const response = await ctx.forward(new Request(`http://localhost/api/${service}/one`), 'address');

  expect(response.status).toBe(404);
});

test('it refuses an address after 600 calls in a minute, and no other address', async () => {
  const ctx = setupTest();

  const call = (address: string) =>
    ctx.forward(new Request('http://localhost/api/game/deliver'), address);

  const replies = await Promise.all(Array.from({ length: 600 }, () => call('home')));
  const refused = await call('home');
  const other = await call('elsewhere');

  expect(replies).toSatisfyAll((reply: Response) => reply.status === 201);
  expect([refused.status, other.status]).toStrictEqual([429, 201]);
});

test('it leaves the live handler in charge until a destination is configured', async () => {
  const ctx = setupTest();
  const disabled = makeForwardingMiddleware({}, () => 'local', { now: () => 0 }, fetch);

  const request = new Request('http://localhost/api/game/read');

  const unchanged = await disabled(request, ctx.next);
  const body = await unchanged.text();

  expect(body).toBe('live');

  const enabled = makeForwardingMiddleware(
    { game: ctx.url },
    () => 'local',
    { now: () => 0 },
    fetch,
  );

  const forwarded = await enabled(request, ctx.next);

  expect(forwarded.status).toBe(201);

  const health = await enabled(new Request('http://localhost/health'), ctx.next);
  const text = await health.text();

  expect(text).toBe('live');
});

test('it passes on a compressed reply as the decoded body, with no headers of the compressed one', async () => {
  const compressed = Bun.gzipSync(JSON.stringify({ kind: 'answered' }));

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () =>
      new Response(compressed, {
        headers: { 'content-encoding': 'gzip', 'content-type': 'application/json' },
        status: 200,
      }),
  });

  onTestFinished(() => server.stop(true));

  const forward = makeForwarder({ game: server.url.origin }, { now: () => 0 }, fetch);

  const reply = await forward(
    new Request('http://localhost/api/game/readContent', { method: 'POST', body: '{}' }),
    'address',
  );

  expect([
    reply.status,
    reply.headers.get('content-encoding'),
    reply.headers.get('content-length'),
    reply.headers.get('content-type'),
    await reply.text(),
  ]).toStrictEqual([200, null, null, 'application/json', '{"kind":"answered"}']);
});
