import { expect, onTestFinished, test } from 'bun:test';
import { exportPKCS8, generateKeyPair } from 'jose';
import { createHoldsClient } from './create-holds-client';

async function setupTest() {
  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const privateKey = await exportPKCS8(keys.privateKey);

  const requests: Array<unknown> = [];
  const replies: Array<Response> = [];

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const body = await request.text();

      requests.push([new URL(request.url).pathname, body]);

      return replies.shift() ?? new Response(null, { status: 503 });
    },
  });

  onTestFinished(() => server.stop(true));

  const client = createHoldsClient({
    from: 'operator',
    origin: server.url.origin,
    privateKey,
    clock: { now: () => 100_000 },
    send: (request) => fetch(request),
    readTrace: () => {},
  });

  return { client, replies, requests };
}

test('it lists the held avatars', async () => {
  const ctx = await setupTest();

  const hold = {
    avatarID: 'avatar1',
    entryID: 'entry1',
    entryKind: 'play',
    version: 8,
    othersOnVersion: 2,
    differences: [{ path: 'core.xp', proved: 1200, sent: 1450 }],
    heldSinceMs: 100_000,
    waitingEntries: 3,
  };

  ctx.replies.push(Response.json({ json: { holds: [hold] } }));

  await expect(ctx.client.list()).resolves.toStrictEqual({ holds: [hold] });
});

test('it names the avatars that are held when the retried one is not', async () => {
  const ctx = await setupTest();

  const answer = { kind: 'not-held', held: [{ avatarID: 'avatar1', version: 8 }] };

  ctx.replies.push(Response.json({ json: answer }));

  const result: unknown = await ctx.client.retry({ avatar: 'avatar2' });

  expect({ result, requests: ctx.requests }).toStrictEqual({
    result: answer,
    requests: [['/services/retryHeldAvatars', '{"json":{"avatar":"avatar2"}}']],
  });
});

test('it throws when the game sends no reply', async () => {
  const ctx = await setupTest();

  await expect(ctx.client.list()).rejects.toThrow('game failed listHeldAvatars (503)');
});
