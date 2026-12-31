import { expect, onTestFinished, test } from 'bun:test';
import { verifyCaller } from '@vers/caller';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { createAccountsClient } from './create-accounts-client';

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
    fetch: () => replies.shift() ?? new Response(null, { status: 500 }),
  });

  onTestFinished(() => server.stop(true));

  const createClient = (origin: string) =>
    createAccountsClient({
      from: 'game',
      origin,
      privateKey,
      clock: { now: () => 100_000 },
      send: (request, timeoutMs) => {
        requests.push(request.clone());
        timeouts.push(timeoutMs);

        return fetch(request);
      },
      readTrace: () => ({ traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) }),
    });

  const client = createClient(server.url.origin);

  return { client, createClient, publicKey, replies, requests, server, timeouts };
}

test.each([{ kind: 'live', isQA: true }, { kind: 'ended' }])('it answers %j', async (session) => {
  const ctx = await setupTest();

  ctx.replies.push(Response.json({ json: session }));

  const answer = await ctx.client.readSession({ accountID: 'ada', sessionID: 'first' });

  const [request] = ctx.requests;

  const body: unknown = await request?.json();

  expect(answer).toStrictEqual(session);
  expect(body).toStrictEqual({ json: { accountID: 'ada', sessionID: 'first' } });
});

test('it sends the call once, signed for the accounts service, under the current trace', async () => {
  const ctx = await setupTest();

  await ctx.client.readSession({ accountID: 'ada', sessionID: 'first' });

  const services = {
    features: [],
    game: [ctx.publicKey],
    operator: [],
    web: [],
    release: [],
  };

  const publicKeys = { players: [], yeses: [], services };

  const sent = await Promise.all(
    ctx.requests.map(async (request) => ({
      caller: await verifyCaller(request, { publicKeys, to: 'accounts', nowMs: 100_000 }),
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
    timeouts: [5000],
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
  ['a state it does not know', () => Response.json({ json: { kind: 'paused' } })],
  [
    'a state under another status',
    () => Response.json({ json: { kind: 'live', isQA: false } }, { status: 206 }),
  ],
  [
    'a form it cannot decode',
    () => new Response('hello', { headers: { 'content-type': 'multipart/form-data' } }),
  ],
  [
    'a header that names a decoder',
    () => new Response('hello', { headers: { 'standard-server': 'form-data' } }),
  ],
])('it answers unknown when the accounts service replies with %s', async (_title, reply) => {
  const ctx = await setupTest();

  ctx.replies.push(reply());

  const answer = await ctx.client.readSession({ accountID: 'ada', sessionID: 'first' });

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test('it answers unknown when nothing listens', async () => {
  const ctx = await setupTest();

  await ctx.server.stop(true);

  const answer = await ctx.client.readSession({ accountID: 'ada', sessionID: 'first' });

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test.each([400, 401, 403])(
  'it throws when the accounts service refuses with %i',
  async (status) => {
    const ctx = await setupTest();

    ctx.replies.push(new Response(null, { status }));

    await expect(ctx.client.readSession({ accountID: 'ada', sessionID: 'first' })).rejects.toThrow(
      `accounts refused readSession (${status})`,
    );
  },
);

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

  await expect(client.readSession({ accountID: 'ada', sessionID: 'first' })).rejects.toThrow(
    'accounts refused readSession (403)',
  );
});
