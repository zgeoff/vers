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

  const client = createKeysClient({
    from: 'game',
    origin: server.url.origin,
    privateKey,
    clock: { now: () => 100_000 },
    send: (request, timeoutMs) => {
      timeouts.push(timeoutMs);

      return fetch(request);
    },
    readTrace: () => ({ traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) }),
  });

  return { client, publicKey, replies, requests, server, timeouts };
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

  const [request] = ctx.requests;

  expect(ctx.requests).toHaveLength(1);
  expect(ctx.timeouts).toStrictEqual([2000]);
  expect(request?.headers.get('traceparent')).toStartWith(`00-${'ab'.repeat(16)}-`);

  const caller = await verifyCaller(request ?? new Request('http://localhost'), {
    publicKeys: {
      players: [],
      yeses: [],
      services: {
        accounts: [],
        features: [],
        game: [ctx.publicKey],
        operator: [],
        publisher: [],
        release: [],
      },
    },
    to: 'keys',
    nowMs: 100_000,
  });

  expect(caller).toStrictEqual({ kind: 'service', from: 'game' });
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
