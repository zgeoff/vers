import { expect, onTestFinished, test } from 'bun:test';
import { NoReplyError } from '@vers/caller';
import { exportPKCS8, generateKeyPair } from 'jose';
import { createGameClient } from './create-game-client';

async function setupTest() {
  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const privateKey = await exportPKCS8(keys.privateKey);

  const requests: Array<unknown> = [];
  const replies: Array<Response> = [];

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const text = await request.text();

      const body: unknown = text === '' ? null : JSON.parse(text);

      requests.push({ path: new URL(request.url).pathname, body });

      return replies.shift() ?? new Response(null, { status: 503 });
    },
  });

  onTestFinished(() => server.stop(true));

  const client = createGameClient(
    {
      from: 'features',
      origin: server.url.origin,
      privateKey,
      clock: { now: () => 100_000 },
      send: (request, timeoutMs) => {
        requests.push({ timeoutMs });

        return fetch(request);
      },
      readTrace: () => ({ traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) }),
    },
    ['fight/damage'],
  );

  return { client, replies, requests, server };
}

test('it sends a payment once with its feature and returns the answer', async () => {
  const ctx = await setupTest();

  const batch = { key: 'one', moves: [{ kind: 'release' as const, holdID: 'a' }], consents: [] };

  ctx.replies.push(Response.json({ json: { kind: 'refused', why: 'no-such-hold' } }));

  const answer = await ctx.client.openLedger('trial').submit(batch);

  expect(answer).toStrictEqual({ kind: 'refused', why: 'no-such-hold' });

  expect(ctx.requests).toStrictEqual([
    { timeoutMs: 5000 },
    { path: '/services/submit', body: { json: { feature: 'trial', batch } } },
  ]);
});

test('it refuses a malformed payment without a call', async () => {
  const ctx = await setupTest();

  const answer = await ctx.client
    .openLedger('trial')
    .submit({ key: 'one', moves: [], consents: [] });

  expect(answer).toStrictEqual({ kind: 'refused', why: 'malformed' });
  expect(ctx.requests).toStrictEqual([]);
});

test('it answers unknown when a payment gets no reply', async () => {
  const ctx = await setupTest();

  const answer = await ctx.client.openLedger('trial').submit({
    key: 'one',
    moves: [{ kind: 'release', holdID: 'a' }],
    consents: [],
  });

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test('it tells an absent sale from a reply it cannot use', async () => {
  const ctx = await setupTest();

  ctx.replies.push(
    Response.json({ json: { kind: 'absent' } }),
    Response.json({ json: { kind: 'absent', extra: true } }),
  );

  const absent = await ctx.client.readCompletion('trial', 'a', 'one');
  const unusable = await ctx.client.readCompletion('trial', 'a', 'one');

  expect([absent, unusable]).toStrictEqual([{ kind: 'absent' }, { kind: 'unknown' }]);
});

test('it tells an absent avatar from a game that cannot reply', async () => {
  const ctx = await setupTest();

  ctx.replies.push(
    Response.json({ json: { kind: 'found', accountID: 'ada' } }),
    Response.json({ json: { kind: 'not-found' } }),
  );

  const found = await ctx.client.readAccountID('a');
  const absent = await ctx.client.readAccountID('b');

  await ctx.server.stop(true);

  const unknown = await ctx.client.readAccountID('a');

  expect([found, absent, unknown]).toStrictEqual([
    { kind: 'found', accountID: 'ada' },
    { kind: 'not-found' },
    { kind: 'unknown' },
  ]);
});

test('it answers unknown for a page that holds another stream of reports', async () => {
  const ctx = await setupTest();

  const report = {
    stream: 'shop',
    avatarID: 'a',
    number: 1,
    playedAtMs: 10,
    worn: [],
    figures: [{ name: 'play/xp', subject: 'trade', amount: 1 }],
  };

  ctx.replies.push(Response.json({ json: { kind: 'reports', last: 1, reports: [report] } }));

  const page = await ctx.client.readReports(0, 500);

  expect(page).toStrictEqual({ kind: 'unknown' });
});

test('it returns an item whose stats it knows', async () => {
  const ctx = await setupTest();

  const item = {
    id: 'drop',
    base: 'axe',
    baseLines: [{ stat: 'fight/damage', amount: 10 }],
    class: 'weapon',
    rarity: 'common',
    slots: 2,
    affixes: [],
    madeFrom: [],
  };

  ctx.replies.push(Response.json({ json: [{ kind: 'free', item }] }));

  const gear: unknown = await ctx.client.openAvatarLedger('a').listGear(null);

  expect(gear).toStrictEqual([{ kind: 'free', item }]);
});

test('it throws that no reply came for an item with a stat it does not know', async () => {
  const ctx = await setupTest();

  const item = {
    id: 'drop',
    base: 'axe',
    baseLines: [{ stat: 'haste/speed', amount: 10 }],
    class: 'weapon',
    rarity: 'common',
    slots: 2,
    affixes: [],
    madeFrom: [],
  };

  ctx.replies.push(Response.json({ json: [item] }));

  await expect(ctx.client.openLedger('trial').readItems(['drop'])).rejects.toBeInstanceOf(
    NoReplyError,
  );
});

test('it returns the live recipes, and throws that no reply came when one has an unknown stat', async () => {
  const ctx = await setupTest();

  const affix = { name: 'keen', title: 'Keen', group: 'damage', weight: 1, fits: ['sword'] };

  const buildItems = (stat: string) => ({
    rarities: [],
    bases: [],
    affixes: [{ ...affix, line: { stat, least: 1, most: 2 } }],
    crafts: [
      {
        name: 'smith/sharpen',
        title: 'Sharpen',
        fits: ['sword'],
        price: [{ name: 'gold', amount: 50 }],
        change: { kind: 'add', affixes: ['keen'] },
      },
    ],
  });

  ctx.replies.push(
    Response.json({ json: buildItems('fight/damage') }),
    Response.json({ json: buildItems('haste/speed') }),
  );

  const items: unknown = await ctx.client.readItemContent();

  expect(items).toStrictEqual(buildItems('fight/damage'));

  await expect(ctx.client.readItemContent()).rejects.toBeInstanceOf(NoReplyError);
});

test('it throws that no reply came for a ledger read the game fails', async () => {
  const ctx = await setupTest();

  await expect(ctx.client.openLedger('trial').readHold('one')).rejects.toBeInstanceOf(NoReplyError);
});

test('it throws when the game refuses a call', async () => {
  const ctx = await setupTest();

  ctx.replies.push(new Response(null, { status: 400 }));

  await expect(ctx.client.readCompletion('trial', 'a', 'one')).rejects.toThrow(
    'game refused readCompletion (400)',
  );
});
