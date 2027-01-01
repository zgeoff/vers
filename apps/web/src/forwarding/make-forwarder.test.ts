import { expect, onTestFinished, test } from 'bun:test';
import { buildTraceparent, createTraceContext } from '@vers/trace';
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
    forward: makeForwarder(
      { game: url, features: url },
      { clock: { now: () => 0 }, readTrace: () => null, send: fetch },
    ),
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
      body: 'test',
    },
  ]);
});

test('it sends a service only the headers that a service reads', async () => {
  const received = Promise.withResolvers<Array<string>>();

  const handleRequest = (request: Request) => {
    received.resolve([...request.headers.keys()]);

    return new Response();
  };

  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handleRequest });

  onTestFinished(() => server.stop(true));

  const forward = makeForwarder(
    { game: server.url.origin },
    { clock: { now: () => 0 }, readTrace: () => null, send: fetch },
  );

  await forward(
    new Request('http://localhost/api/game/deliver', {
      method: 'POST',
      headers: {
        authorization: 'Bearer test',
        'content-type': 'application/json',
        cookie: 'session=test',
        'fly-client-ip': '203.0.113.7',
        'keep-alive': '5',
        'x-vers-app': '1',
      },
    }),
    'address',
  );

  const names = await received.promise;

  expect(names).toIncludeAllMembers(['authorization', 'content-type', 'x-vers-app']);
  expect(names).not.toIncludeAnyMembers(['cookie', 'fly-client-ip', 'keep-alive']);
});

test("it continues this server's trace in the call to a service", async () => {
  const received = Promise.withResolvers<string | null>();

  const handleRequest = (request: Request) => {
    received.resolve(request.headers.get('traceparent'));

    return new Response();
  };

  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handleRequest });

  onTestFinished(() => server.stop(true));

  const trace = createTraceContext();

  const forward = makeForwarder(
    { game: server.url.origin },
    { clock: { now: () => 0 }, readTrace: () => trace, send: fetch },
  );

  await forward(new Request('http://localhost/api/game/listAvatars'), 'address');

  const traceparent = await received.promise;

  expect(traceparent).toBe(buildTraceparent(trace));
});

test('it drops the encoding of a compressed reply, whose body it has decoded', async () => {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () =>
      new Response(Bun.gzipSync('{"json":[]}'), {
        headers: { 'content-encoding': 'gzip', 'content-type': 'application/json' },
      }),
  });

  onTestFinished(() => server.stop(true));

  const forward = makeForwarder(
    { game: server.url.origin },
    { clock: { now: () => 0 }, readTrace: () => null, send: fetch },
  );

  const reply = await forward(new Request('http://localhost/api/game/listAvatars'), 'address');

  expect({
    body: await reply.text(),
    encoding: reply.headers.get('content-encoding'),
    length: reply.headers.get('content-length'),
    type: reply.headers.get('content-type'),
  }).toStrictEqual({
    body: '{"json":[]}',
    encoding: null,
    length: null,
    type: 'application/json',
  });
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

  const disabled = makeForwardingMiddleware({}, () => 'local', {
    clock: { now: () => 0 },
    readTrace: () => null,
    send: fetch,
  });

  const request = new Request('http://localhost/api/game/read');

  const unchanged = await disabled(request, ctx.next);
  const body = await unchanged.text();

  expect(body).toBe('live');

  const enabled = makeForwardingMiddleware({ game: ctx.url }, () => 'local', {
    clock: { now: () => 0 },
    readTrace: () => null,
    send: fetch,
  });

  const forwarded = await enabled(request, ctx.next);

  expect(forwarded.status).toBe(201);

  const health = await enabled(new Request('http://localhost/health'), ctx.next);
  const text = await health.text();

  expect(text).toBe('live');
});
