import { expect, onTestFinished, test } from 'bun:test';
import { verifyCaller } from '@vers/caller';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { createKeysClient } from './create-keys-client';

async function setupTest() {
  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const privateKey = await exportPKCS8(keys.privateKey);
  const publicKey = await exportSPKI(keys.publicKey);

  const requests: Array<Request> = [];
  const timeouts: Array<number> = [];
  const replies: Array<Response> = [];

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (request) => {
      requests.push(request.clone());

      return replies.shift() ?? new Response(null, { status: 500 });
    },
  });

  onTestFinished(() => server.stop(true));

  const createClient = (origin: string) =>
    createKeysClient({
      from: 'game',
      origin,
      privateKey,
      clock: { now: () => 100_000 },
      send: (request, timeoutMs) => {
        timeouts.push(timeoutMs);

        return fetch(request);
      },
      readTrace: () => ({ traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) }),
    });

  const client = createClient(server.url.origin);

  return { client, createClient, publicKey, replies, requests, server, timeouts };
}

test('it returns the bytes of the key', async () => {
  const ctx = await setupTest();

  ctx.replies.push(Response.json({ json: { kind: 'key', key: '0f'.repeat(32) } }));

  const answer = await ctx.client.readNodeKey('ada', 'node');

  expect(answer).toStrictEqual({ kind: 'key', key: new Uint8Array(32).fill(15) });
});

test('it sends the call once, signed for the keys service, under the current trace', async () => {
  const ctx = await setupTest();

  await ctx.client.readNodeKey('ada', 'node');

  const services = {
    accounts: [],
    features: [],
    game: [ctx.publicKey],
    operator: [],
    publisher: [],
    release: [],
  };

  const publicKeys = { players: [], yeses: [], services };

  const sent = await Promise.all(
    ctx.requests.map(async (request) => ({
      caller: await verifyCaller(request, { publicKeys, to: 'keys', nowMs: 100_000 }),
      trace: request.headers.get('traceparent'),
    })),
  );

  expect({ sent, timeouts: ctx.timeouts }).toStrictEqual({
    sent: [
      {
        caller: { kind: 'service', from: 'game' },
        trace: expect.stringMatching(/^00-(?:ab){16}-[\da-f]{16}-[\da-f]{2}$/u),
      },
    ],
    timeouts: [2000],
  });
});

test.each([
  ['a failure', () => new Response(null, { status: 500 })],
  ['a restart', () => new Response(null, { status: 503 })],
  [
    'a page of HTML',
    () => new Response('<p>hello</p>', { headers: { 'content-type': 'text/html' } }),
  ],
  [
    'half of its JSON',
    () => new Response('{"json":', { headers: { 'content-type': 'application/json' } }),
  ],
  ['a key of the wrong length', () => Response.json({ json: { kind: 'key', key: '0f' } })],
  [
    'a key under another status',
    () => Response.json({ json: { kind: 'key', key: '0f'.repeat(32) } }, { status: 206 }),
  ],
  [
    'a form it cannot decode',
    () => new Response('hello', { headers: { 'content-type': 'multipart/form-data' } }),
  ],
  [
    'a header that names a decoder',
    () => new Response('hello', { headers: { 'standard-server': 'form-data' } }),
  ],
])('it answers unknown when the keys service replies with %s', async (_title, reply) => {
  const ctx = await setupTest();

  ctx.replies.push(reply());

  const answer = await ctx.client.readNodeKey('ada', 'node');

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test('it answers unknown when nothing listens', async () => {
  const ctx = await setupTest();

  await ctx.server.stop(true);

  const answer = await ctx.client.readNodeKey('ada', 'node');

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test.each([400, 401, 403])('it throws when the keys service refuses with %i', async (status) => {
  const ctx = await setupTest();

  ctx.replies.push(new Response(null, { status }));

  await expect(ctx.client.readNodeKey('ada', 'node')).rejects.toThrow(
    `keys refused readNodeKey (${status})`,
  );
});

test('it throws a refusal whose body breaks off', async () => {
  const ctx = await setupTest();

  const listener = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      data: (socket) => {
        socket.end('HTTP/1.1 403 Forbidden\r\ncontent-length: 10\r\n\r\npart');
      },
    },
  });

  onTestFinished(() => {
    listener.stop(true);
  });

  const client = ctx.createClient(`http://127.0.0.1:${listener.port}`);

  await expect(client.readNodeKey('ada', 'node')).rejects.toThrow('keys refused readNodeKey (403)');
});
