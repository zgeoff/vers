import { expect, onTestFinished, test } from 'bun:test';
import { exportPKCS8, generateKeyPair } from 'jose';
import { createTestAccountsClient } from './create-test-accounts-client';

async function setupTest() {
  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const privateKey = await exportPKCS8(keys.privateKey);

  const requests: Array<unknown> = [];
  const replies: Array<Response> = [];

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const body: unknown = await request.json();

      requests.push([new URL(request.url).pathname, body]);

      return replies.shift() ?? new Response(null, { status: 503 });
    },
  });

  onTestFinished(() => server.stop(true));

  const client = createTestAccountsClient({
    from: 'web',
    origin: server.url.origin,
    privateKey,
    clock: { now: () => 100_000 },
    send: (request) => fetch(request),
    readTrace: () => {},
  });

  return { client, replies, requests };
}

test('it sends each call to the game and returns the answer', async () => {
  const ctx = await setupTest();

  ctx.replies.push(
    Response.json({ json: { kind: 'name-taken' } }),
    Response.json({ json: { avatars: 1 } }),
  );

  const avatar = { accountID: 'ada', requestID: 'seed-1', name: 'Heron', way: 'trade' } as const;

  const answers = [
    await ctx.client.createAvatar(avatar),
    await ctx.client.reset({ accountID: 'ada', keepsAvatars: true }),
  ];

  expect({ answers, requests: ctx.requests }).toStrictEqual({
    answers: [{ kind: 'name-taken' }, { avatars: 1 }],
    requests: [
      ['/services/createTestAvatar', { json: avatar }],
      ['/services/resetTestAccount', { json: { accountID: 'ada', keepsAvatars: true } }],
    ],
  });
});

test('it answers unknown when the game sends no reply', async () => {
  const ctx = await setupTest();
  const answer = await ctx.client.reset({ accountID: 'ada', keepsAvatars: false });

  expect(answer).toStrictEqual({ kind: 'unknown' });
});
