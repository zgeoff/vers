import { expect, test } from 'bun:test';
import { createStage } from '@vers/fight';
import type { StageInput } from '@vers/fight';
import { buildContentSchema } from './avatar/content/build-content-schema';
import { buildHalfwayXP, buildStartingAvatar } from './avatar/index';
import * as rules from './index';
import { runSample } from './run-fight-sample';
import { buildContent } from './test-utils/chains/build-content';
import type { FightSampleInput } from './types';
import { buildFightSample, runWorkshopSample } from './workshop/index';

function setupTest() {
  const content = buildContent();

  const input: FightSampleInput = {
    content,
    activity: 'map-fight',
    pool: 'woods',
    difficulty: 1,
    fightSeed: '000102030405060708090a0b0c0d0e0f',
  };

  const buildDen = (id: string, skill: string) => {
    const [wolf] = content.encounter.archetypes;

    if (!wolf) {
      throw new Error('Missing wolf');
    }

    const document: FightSampleInput['content'] = {
      ...content,
      encounter: {
        ...content.encounter,
        archetypes: [
          wolf,
          {
            ...wolf,
            id,
            skills: [{ id: skill, damageMilli: 10_000, attackMs: 1000 }],
            baseLife: 30,
            lines: [
              { stat: 'bleeding/chance', amount: 1_000_000 },
              { stat: 'bleeding/damage', amount: 1400 },
            ],
          },
        ],
        pools: [
          ...content.encounter.pools,
          { id: 'den', entries: [{ archetypeID: id, weight: 1 }] },
        ],
      },
    };

    return { ...input, content: buildContent(document), pool: 'den' };
  };

  return { content, input, buildDen };
}

test.each([1, 100] as const)(
  'it matches the released sample with a listener at difficulty %i',
  (difficulty) => {
    const ctx = setupTest();
    const input = { ...ctx.input, difficulty };
    const moments: Array<string> = [];

    const answer = runWorkshopSample(input, { level: difficulty }, (moment) => {
      moments.push(moment.kind);
    });

    expect(answer).toStrictEqual(buildFightSample(input));
    expect(moments).toContain('hit-finished');
  },
);

test('it plays a custom build on the same intermediate difficulty with and without a listener', () => {
  const ctx = setupTest();
  const input = { ...ctx.input, difficulty: 3 };

  const build = {
    level: 2,
    intoLevelPercent: 0,
    lines: [{ stat: 'fight/life', amount: 10_000 }],
    skills: [{ id: 'jab', damageMilli: 45_000, attackMs: 250 }],
  } as const;

  const answer = runWorkshopSample(input, build);
  const moments: Array<string> = [];

  const withListener = runWorkshopSample(input, build, (moment) => {
    moments.push(moment.kind);
  });

  expect(withListener).toStrictEqual(answer);
  expect(moments).toContain('hit-finished');

  expect(answer).toMatchObject({
    kind: 'played',
    lifeMilli: 230_000,
    chargedMs: 5501,
    xpChange: 135,
    damage: [{ by: 'avatar', from: 'jab', lostMilli: 90_000 }],
  });
});

test('it uses the specified level progress for defeat loss', () => {
  const ctx = setupTest();

  const answer = runWorkshopSample(
    { ...ctx.input, difficulty: 100 },
    { level: 2, intoLevelPercent: 20 },
  );

  expect(answer).toMatchObject({ kind: 'played', xpChange: -6 });
});

test('it plays the released sample with the step 4 build and ordinary XP and drops', () => {
  const ctx = setupTest();
  const answer = rules.buildFightSample(ctx.input);

  expect(buildFightSample).toBe(rules.buildFightSample);

  expect(answer).toMatchObject({
    kind: 'played',
    outcome: { end: 'won', atMs: 2501, total: { xp: 20 } },
    lifeMilli: 180_000,
    maxLifeMilli: 200_000,
    chargedMs: 7501,
    xpChange: 45,
    damage: [
      { by: 'wolf', from: 'weapon', lostMilli: 20_000 },
      { by: 'avatar', from: 'weapon', lostMilli: 30_000 },
    ],
    drops: [
      { rolls: 2, chanceMillionths: 500_000, least: 1, most: 2 },
      { rolls: 2, chanceMillionths: 100_000, least: 1, most: 1 },
      { rolls: 2, chanceMillionths: 100_000, least: 1, most: 1 },
    ],
  });
});

test('it charges the halfway level 100 defeat loss and counts only life actually lost', () => {
  const ctx = setupTest();
  const result = rules.buildFightSample({ ...ctx.input, difficulty: 100 });

  expect(result).toMatchObject({
    kind: 'played',
    outcome: { end: 'defeated', cause: 'death', atMs: 3001 },
    chargedMs: 8001,
    damage: [
      { by: 'wolf', from: 'weapon', lostMilli: 2_180_000 },
      { by: 'avatar', from: 'weapon', lostMilli: 30_000 },
    ],
    lifeMilli: 0,
    maxLifeMilli: 2_180_000,
    xpChange: -995,
    drops: [],
  });
});

test.each([
  ['bear', 'weapon', 'bear', 'weapon'],
  ['avatar', 'weapon', 'enemy/avatar', 'weapon'],
  ['bear', 'bleeding', 'bear', 'skill/bleeding'],
])(
  'it separates avatar, enemy, hit and effect damage in the selected pool for %s using %s',
  (enemy, skill, by, from) => {
    const ctx = setupTest();
    const input = ctx.buildDen(enemy, skill);
    const result = rules.buildFightSample(input);

    expect(result).toMatchObject({
      kind: 'played',
      damage: [
        { by, from, lostMilli: 40_000 },
        { by: 'avatar', from: 'weapon', lostMilli: 60_000 },
        { by, from: 'bleeding', lostMilli: 11_200 },
      ],
      drops: [],
    });
  },
);

test('it reports an unknown activity', () => {
  const ctx = setupTest();

  expect(rules.buildFightSample({ ...ctx.input, activity: 'missing' })).toStrictEqual({
    kind: 'refused',
    reason: 'unknown-activity',
  });
});

test.each([
  { pool: 'missing' },
  { extra: 1 },
  { fightSeed: '00' },
  { fightSeed: 'g'.repeat(32) },
  { difficulty: 50 },
  { content: null },
])('it refuses malformed sample input %j', (change) => {
  const ctx = setupTest();

  expect(
    Reflect.apply(rules.buildFightSample, undefined, [{ ...ctx.input, ...change }]),
  ).toStrictEqual({ kind: 'refused', reason: 'malformed' });
});

test('it omits drops that need a mark', () => {
  const ctx = setupTest();

  const content: FightSampleInput['content'] = {
    ...ctx.content,

    counted: [
      ...ctx.content.counted,
      { name: 'hunt', title: 'Hunt', most: 1, trades: false },
      { name: 'head', title: 'Head', most: 1, trades: false },
    ],
    drops: [
      {
        enemy: 'wolf',
        gives: [
          { kind: 'count', name: 'head', needs: 'hunt', least: 1, most: 1, chance: 1_000_000 },
        ],
      },
    ],
  };

  expect(rules.buildFightSample({ ...ctx.input, content })).toMatchObject({
    kind: 'played',
    drops: [],
  });
});

test('it plays arrivals with and without a listener, and names each wolf in the damage', () => {
  const ctx = setupTest();

  const content: FightSampleInput['content'] = {
    ...ctx.content,
    activities: [
      {
        id: 'holdout',
        maximumMs: 6000,
        startCostMs: 0,
        encounter: { kind: 'arrivals', everyMs: 2000, lastsMs: 6000 },
      },
    ],
  };

  const input = { ...ctx.input, content, activity: 'holdout' };
  const arrivals: Array<number> = [];

  const answer = runWorkshopSample(input, { level: 1 }, (moment) => {
    if (moment.kind === 'enemies-arrived') {
      arrivals.push(moment.atUs);
    }
  });

  expect(arrivals).toStrictEqual([0, 2_000_000, 4_000_000]);
  expect(answer).toStrictEqual(buildFightSample(input));

  expect(answer).toMatchObject({
    kind: 'played',
    outcome: { end: 'won', atMs: 6000, total: { xp: 30, drops: [{ enemy: 'wolf', count: 3 }] } },
    damage: [
      { by: 'wolf', from: 'weapon', lostMilli: 30_000 },
      { by: 'avatar', from: 'weapon', lostMilli: 45_000 },
    ],
  });
});

test('it charges for the selected activity on timeout', () => {
  const ctx = setupTest();

  const content: FightSampleInput['content'] = {
    ...ctx.content,
    activities: [
      ...ctx.content.activities,
      { id: 'short', maximumMs: 100, startCostMs: 23, encounter: { kind: 'waves' } },
    ],
  };

  expect(rules.buildFightSample({ ...ctx.input, content, activity: 'short' })).toMatchObject({
    kind: 'played',
    chargedMs: 123,
    xpChange: -5,
    outcome: { end: 'defeated', cause: 'time-limit' },
  });
});

test('it accepts a complete document with a craft validated by the workshop', () => {
  const ctx = setupTest();
  const schema = buildContentSchema(['bleeding/chance', 'bleeding/damage'], ['crafting']);

  const content = schema.parse(
    {
      ...ctx.content,
      items: {
        ...ctx.content.items,
        crafts: [
          {
            name: 'crafting/sharpen',
            title: 'Sharpen',
            fits: ['sword'],
            change: { kind: 'add', affixes: ['jagged'] },
          },
        ],
      },
    },
    { jitless: true },
  );

  expect(rules.buildFightSample({ ...ctx.input, content })).toMatchObject({
    kind: 'played',
    xpChange: 45,
  });
});

test('it counts the original damage even if a listener rewrites its copy of the hit', () => {
  const ctx = setupTest();

  const result = runWorkshopSample(ctx.input, { level: 1 }, (moment) => {
    if (moment.kind === 'hit-finished') {
      Object.assign(moment.lost, { lostMilli: 0 });
    }
  });

  expect(result).toStrictEqual(buildFightSample(ctx.input));
});

test('it sends the pinned woods fight 14 input to the stage', async () => {
  const root = new URL('../../../', import.meta.url);

  const fixture = await Bun.file(new URL('modules/workshop/woods.json', root)).text();
  const pinned: unknown = await Bun.file(new URL('preview/fight-14.json', root)).json();

  const content = buildContent(JSON.parse(fixture));
  const xp = buildHalfwayXP(1);

  const seed = new Bun.CryptoHasher('sha256')
    .update('vers/workshop-fight/v1|1|14')
    .digest('hex')
    .slice(0, 32);

  const inputs: Array<StageInput> = [];
  const moments: Array<string> = [];

  const answer = runSample(
    { content, activity: 'map-fight', pool: 'woods', difficulty: 1, fightSeed: seed },
    xp,
    {
      avatar: buildStartingAvatar(content, xp),
      onMoment(moment) {
        moments.push(JSON.stringify(moment));
      },
      start(effects, input, options) {
        inputs.push(structuredClone(input));

        return createStage(effects, input, options);
      },
    },
  );

  expect(seed).toBe('b5e7d27239ff0949a93c510f5b032f2e');
  expect([pinned]).toStrictEqual(inputs);
  expect(moments).toHaveLength(73);

  expect(new Bun.CryptoHasher('sha256').update(moments.join('\n')).digest('hex')).toBe(
    '08322c9f1568f08af35379f2939c66295b13c587bba8ae9d3c6d916203befcad',
  );

  expect(answer).toMatchObject({
    kind: 'played',
    lifeMilli: 0,
    maxLifeMilli: 200_000,
    outcome: { atMs: 12_251, end: 'defeated', cause: 'death' },
  });
});
