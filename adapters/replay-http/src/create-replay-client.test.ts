import { expect, onTestFinished, test } from 'bun:test';
import type { FightToReplay } from '@vers/play/contract';
import { exportPKCS8, generateKeyPair } from 'jose';
import { createReplayClient } from './create-replay-client';

async function setupTest() {
  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const privateKey = await exportPKCS8(keys.privateKey);

  const bodies: Array<unknown> = [];
  const timeouts: Array<number> = [];
  const replies: Array<Response> = [];

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const body: unknown = await request.json();

      bodies.push(body);

      return replies.shift() ?? new Response(null, { status: 500 });
    },
  });

  onTestFinished(() => server.stop(true));

  const client = createReplayClient(
    {
      from: 'game',
      origin: server.url.origin,
      privateKey,
      clock: { now: () => 100_000 },
      send: (request, timeoutMs) => {
        timeouts.push(timeoutMs);

        return fetch(request);
      },
      readTrace: () => ({ traceID: 'ab'.repeat(16), spanID: 'cd'.repeat(8) }),
    },
    ['fight/life', 'fight/damage'],
  );

  const hash = '0'.repeat(64);

  const fight: FightToReplay = {
    settled: {
      entryID: null,
      openEntryID: null,
      avatarID: 'ada',
      mapSeed: 1,
      core: null,
      records: [],
      xp: 0,
      level: 1,
    },
    entry: {
      id: hash,
      avatarID: 'ada',
      historyID: 'history',
      previousID: 'history',
      version: 1,
      kind: 'close-stage',
      role: 'closes',
      body: null,
      facts: [],
      playedMs: 0,
      result: hash,
      stated: { core: null, pay: null, puts: [] },
      deviceAtMs: 1,
      steps: [],
      nodes: [],
      gear: [
        {
          kind: 'wear',
          id: 'sword',
          class: 'weapon',
          lines: [{ stat: 'fight/damage', amount: 2000 }],
          rightID: 'right',
        },
      ],
      content: {
        contentVersion: 'one',
        gear: {
          slots: [{ id: 'weapon', title: 'Weapon', takes: ['weapon'], emptyLines: [] }],
          skills: [{ id: 'weapon', title: 'Swing', leastMilli: 1, mostMilli: 1, attackMs: 1 }],
        },
        encounter: {
          contentVersion: 'one',
          archetypes: [],
          pools: [{ id: 'woods', entries: [{ archetypeID: 'wolf', weight: 1 }] }],
          tuning: {
            waveCountMin: 1,
            waveCountMax: 1,
            waveSizeMin: 1,
            waveSizeMax: 1,
            growthPercent: 100,
          },
        },
        avatar: { lines: [] },
        stats: [],
        activities: [],
        items: { rarities: [], bases: [], affixes: [], crafts: [] },
        counted: [],
        drops: [],
      },
    },
    stageKey: new Uint8Array(32).fill(15),
    rulesFile: { hash, source: 'export {}' },
  };

  const proved = {
    kind: 'proved' as const,
    state: fight.settled,
    figures: [],
    drops: [],
    worn: [{ itemID: 'sword', class: 'weapon' }],
  };

  return { bodies, client, fight, proved, replies, server, timeouts };
}

test('it sends the stage key in hex, once, and waits 35 seconds', async () => {
  const ctx = await setupTest();

  await ctx.client.play(ctx.fight);

  expect(ctx.bodies).toStrictEqual([{ json: { ...ctx.fight, stageKey: '0f'.repeat(32) } }]);
  expect(ctx.timeouts).toStrictEqual([35_000]);
});

test('it returns a proof whose item has a stat of the game', async () => {
  const ctx = await setupTest();

  const item = {
    id: 'item',
    base: 'blade',
    baseLines: [{ stat: 'fight/damage' as const, amount: 200 }],
    class: 'weapon',
    rarity: 'common',
    slots: 2,
    affixes: [],
    madeFrom: [],
  };

  const proof = {
    ...ctx.proved,
    figures: [{ name: 'fight/kills' as const, subject: 'wolf', amount: 2 }],
    drops: [{ kind: 'item' as const, item, needs: null }],
  };

  ctx.replies.push(Response.json({ json: proof }));

  const answer = await ctx.client.play(ctx.fight);

  expect(answer).toStrictEqual(proof);
});

test('it answers unknown when an item has a stat that the game does not know', async () => {
  const ctx = await setupTest();

  const item = {
    id: 'item',
    base: 'blade',
    baseLines: [{ stat: 'unknown/stat', amount: 200 }],
    class: 'weapon',
    rarity: 'common',
    slots: 2,
    affixes: [],
    madeFrom: [],
  };

  const drops = [{ kind: 'item', item, needs: null }];

  ctx.replies.push(Response.json({ json: { ...ctx.proved, drops } }));

  const answer = await ctx.client.play(ctx.fight);

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test.each([
  ['the XP that the game adds itself', { name: 'play/xp', subject: '', amount: 1 }],
  ['a negative amount', { name: 'fight/kills', subject: 'wolf', amount: -1 }],
  ['part of a kill', { name: 'fight/kills', subject: 'wolf', amount: 0.5 }],
])('it answers differs when a figure holds %s', async (_title, figure) => {
  const ctx = await setupTest();

  ctx.replies.push(Response.json({ json: { ...ctx.proved, figures: [figure] } }));

  const answer = await ctx.client.play(ctx.fight);

  expect(answer).toStrictEqual({
    kind: 'differs',
    differences: [{ path: 'figures', proved: [figure], sent: null }],
  });
});

test.each([
  { kind: 'busy' as const },
  { kind: 'stopped' as const, reason: 'deadline' as const },
  { kind: 'differs' as const, differences: [{ path: 'playedMs', proved: 1, sent: 2 }] },
])('it passes on a fight that $kind', async (proof) => {
  const ctx = await setupTest();

  ctx.replies.push(Response.json({ json: proof }));

  const answer = await ctx.client.play(ctx.fight);

  expect(answer).toStrictEqual(proof);
});

test('it answers unknown to a fight and to a chain check when nothing listens', async () => {
  const ctx = await setupTest();

  await ctx.server.stop(true);

  const answers = await Promise.all([
    ctx.client.play(ctx.fight),
    ctx.client.playChains(ctx.fight.rulesFile, []),
  ]);

  expect(answers).toStrictEqual([{ kind: 'unknown' }, { kind: 'unknown' }]);
});

test('it names the chain that differs', async () => {
  const ctx = await setupTest();

  ctx.replies.push(Response.json({ json: { kind: 'differs', chain: 'win' } }));

  const answer = await ctx.client.playChains(ctx.fight.rulesFile, []);

  expect(answer).toStrictEqual({ kind: 'differs', chain: 'win' });
});

test('it throws when the replay service refuses the fight', async () => {
  const ctx = await setupTest();

  ctx.replies.push(new Response(null, { status: 400 }));

  await expect(ctx.client.play(ctx.fight)).rejects.toThrow('replay refused play (400)');
});
