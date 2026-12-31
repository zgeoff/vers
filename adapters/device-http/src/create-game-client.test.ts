import { expect, onTestFinished, test } from 'bun:test';
import { APP_NUMBER } from '@vers/game-contract/constants';
import { createGameClient } from './create-game-client';

function setupTest() {
  const requests: Array<unknown> = [];
  const replies: Array<Response> = [];

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      requests.push({
        path: new URL(request.url).pathname,
        app: request.headers.get('x-vers-app'),
        body: await request.text(),
      });

      return replies.shift() ?? new Response(null, { status: 503 });
    },
  });

  onTestFinished(() => server.stop(true));

  const timers = new Map<() => void, number>();

  const clock = {
    schedule: (fire: () => void, delayMs: number) => {
      timers.set(fire, delayMs);

      return () => {
        timers.delete(fire);
      };
    },
  };

  const client = createGameClient({
    url: `${server.url.origin}/api/game`,
    statNames: ['fight/damage'],
    send: (request) => fetch(request),
    clock,
  });

  return { client, clock, replies, requests, server, timers };
}

test('it sends a call under its address with the app number and returns the answer', async () => {
  const ctx = setupTest();

  ctx.replies.push(Response.json({ json: { kind: 'renamed' } }));

  const answer = await ctx.client.renameAvatar({ avatarID: 'a', name: 'Sage' });

  expect(answer).toStrictEqual({ kind: 'answered', value: { kind: 'renamed' } });

  expect(ctx.requests).toStrictEqual([
    {
      path: '/api/game/renameAvatar',
      app: String(APP_NUMBER),
      body: '{"json":{"avatarID":"a","name":"Sage"}}',
    },
  ]);
});

test.each([
  { status: 401, kind: 'session-expired' },
  { status: 404, kind: 'not-found' },
  { status: 426, kind: 'app-outdated' },
  { status: 206, kind: 'no-answer' },
  { status: 400, kind: 'no-answer' },
  { status: 503, kind: 'no-answer' },
] as const)('it answers $kind to status $status', async (row) => {
  const ctx = setupTest();

  ctx.replies.push(Response.json({ json: [] }, { status: row.status }));

  const answer = await ctx.client.listAvatars();

  expect(answer).toStrictEqual({ kind: row.kind });
});

test.each([
  { name: 'null', reply: null },
  { name: 'an avatar with fields missing', reply: { kind: 'created', avatar: { name: 'Sage' } } },
  { name: 'another limit', reply: { kind: 'too-many', most: 6 } },
])('it answers no-answer when the game replies with $name', async (row) => {
  const ctx = setupTest();

  ctx.replies.push(Response.json({ json: row.reply }));

  const answer = await ctx.client.createAvatar({ requestID: 'one', name: 'Sage', way: 'trade' });

  expect(answer).toStrictEqual({ kind: 'no-answer' });
});

test('it answers no-answer when the reply is not JSON', async () => {
  const ctx = setupTest();

  ctx.replies.push(new Response('<html>'));

  const answer = await ctx.client.listAvatars();

  expect(answer).toStrictEqual({ kind: 'no-answer' });
});

test('it answers no-answer when nothing listens', async () => {
  const ctx = setupTest();

  await ctx.server.stop(true);

  const answer = await ctx.client.listAvatars();

  expect(answer).toStrictEqual({ kind: 'no-answer' });
});

test('it gives up on a call after 15 seconds and aborts its request', async () => {
  const ctx = setupTest();
  const sent = Promise.withResolvers<AbortSignal>();

  const client = createGameClient({
    url: `${ctx.server.url.origin}/api/game`,
    statNames: ['fight/damage'],
    send: (request) => {
      sent.resolve(request.signal);

      return new Promise(() => {});
    },
    clock: ctx.clock,
  });

  const pending = client.listAvatars();

  const signal = await sent.promise;

  const [[fire, delayMs] = []] = ctx.timers;

  fire?.();

  const answer = await pending;

  expect({ answer, delayMs, aborted: signal.aborted }).toStrictEqual({
    answer: { kind: 'no-answer' },
    delayMs: 15_000,
    aborted: true,
  });
});

test('it leaves no timer behind once the game answers', async () => {
  const ctx = setupTest();

  ctx.replies.push(Response.json({ json: [] }));

  const answer = await ctx.client.listAvatars();

  expect(answer).toStrictEqual({ kind: 'answered', value: [] });
  expect(ctx.timers.size).toBe(0);
});

test('it returns a page of rewards whose stats the game knows', async () => {
  const ctx = setupTest();

  const item = {
    id: 'drop',
    base: 'rusty-sword',
    baseLines: [{ stat: 'fight/damage' as const, amount: 1 }],
    class: 'sword',
    rarity: 'common',
    slots: 2,
    affixes: [],
    madeFrom: [],
  };

  const page = {
    kind: 'page' as const,
    rewards: [{ entryID: 'one', xp: 1, items: [item], counts: [] }],
    nextCursor: null,
  };

  ctx.replies.push(Response.json({ json: page }));

  const answer = await ctx.client.readRewards({ avatarID: 'a', cursor: null });

  expect(answer).toStrictEqual({ kind: 'answered', value: page });
});

test('it answers no-answer to an item with a stat the game does not know', async () => {
  const ctx = setupTest();

  const item = {
    id: 'drop',
    base: 'rusty-sword',
    baseLines: [{ stat: 'fight/luck', amount: 1 }],
    class: 'sword',
    rarity: 'common',
    slots: 2,
    affixes: [],
    madeFrom: [],
  };

  const reward = { entryID: 'one', xp: 1, items: [item], counts: [] };

  ctx.replies.push(Response.json({ json: { kind: 'page', rewards: [reward], nextCursor: null } }));

  const answer = await ctx.client.readRewards({ avatarID: 'a', cursor: null });

  expect(answer).toStrictEqual({ kind: 'no-answer' });
});

test('it returns content in a shape it does not know when the content names its version', async () => {
  const ctx = setupTest();
  const content = { contentVersion: '2', bosses: [{ id: 'dragon' }] };

  ctx.replies.push(Response.json({ json: content }));

  const answer = await ctx.client.readContent({ contentVersion: '2' });

  expect(answer).toMatchObject({ kind: 'answered', value: content });
});

test('it answers no-answer to content with no version', async () => {
  const ctx = setupTest();

  ctx.replies.push(Response.json({ json: { activities: [] } }));

  const answer = await ctx.client.readContent({ contentVersion: '1' });

  expect(answer).toStrictEqual({ kind: 'no-answer' });
});
