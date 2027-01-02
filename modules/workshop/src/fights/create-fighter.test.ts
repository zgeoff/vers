import { expect, test } from 'bun:test';
import { createStage, defineEffect } from '@vers/fight';
import type { StageInput } from '@vers/fight';
import * as rules from '@vers/rules';
import type { ContentDocument, RulesFile } from '@vers/rules';
import { buildContentSchema } from '@vers/rules/content';
import { buildContent } from '@vers/rules/fixtures';
import { statNames } from '@vers/stats/names';
import invariant from 'tiny-invariant';
import { buildWoodsContent } from '../test-utils/build-woods-content';
import { buildFightSeed } from './build-fight-seed';
import { createFighter } from './create-fighter';

function setupTest() {
  const content = buildContent();
  const build = { level: 1, intoLevelPercent: 50, worn: [], lines: [] };
  const setup = { content, activity: 'map-fight', stage: 1, pool: 'woods', difficulty: 1, build };

  const buildDen = (id: string, skill: string): ContentDocument => {
    const [wolf] = content.encounter.archetypes;

    invariant(wolf);

    const enemy = {
      ...wolf,
      id,
      skills: [{ id: skill, leastMilli: 10_000, mostMilli: 10_000, attackMs: 1000 }],
      baseLife: 30,
    };

    const den = { id: 'den', entries: [{ archetypeID: id, weight: 1 }] };

    return buildContent({
      ...content,
      encounter: {
        ...content.encounter,
        archetypes: [wolf, enemy],
        pools: [...content.encounter.pools, den],
      },
    });
  };

  // takes one point of life after each hit, in the name of whoever hit
  const sting = defineEffect({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'hit-finished' && event.hit.to === view.self && view.self === 'avatar-0'
        ? { state, moves: [{ kind: 'hurt', by: event.hit.by, to: view.self, amountMilli: 1000 }] }
        : null,
  });

  const stinging: RulesFile = {
    ...rules,
    createStage: (input, options) => createStage([sting], input, options),
  };

  return { content, setup, buildDen, stinging, seed: '000102030405060708090a0b0c0d0e0f' };
}

test('it gives the XP, the time and the drop chances that a map fight gives', () => {
  const ctx = setupTest();

  expect(createFighter(rules, ctx.setup)(ctx.seed)).toMatchObject({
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

test('it charges a defeat at level 100, and counts only the life that was lost', () => {
  const ctx = setupTest();
  const build = { ...ctx.setup.build, level: 100 };

  expect(createFighter(rules, { ...ctx.setup, difficulty: 100, build })(ctx.seed)).toMatchObject({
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

test('it takes the XP of a defeat from how far the build is into its level', () => {
  const ctx = setupTest();
  const build = { level: 2, intoLevelPercent: 20, worn: [], lines: [] };

  expect(createFighter(rules, { ...ctx.setup, difficulty: 100, build })(ctx.seed)).toMatchObject({
    kind: 'played',
    xpChange: -6,
  });
});

test('it plays a build that no avatar could have, alike with and without a listener', () => {
  const ctx = setupTest();

  const build = {
    level: 2,
    intoLevelPercent: 0,
    worn: [],
    lines: [{ stat: 'fight/life', amount: 10_000 }],
    skills: [{ id: 'jab', leastMilli: 45_000, mostMilli: 45_000, attackMs: 250 }],
  } as const;

  const playFight = createFighter(rules, { ...ctx.setup, difficulty: 3, build });
  const moments: Array<string> = [];

  const heard = playFight(ctx.seed, (moment) => {
    moments.push(moment.kind);
  });

  const answer = playFight(ctx.seed);

  expect(heard).toStrictEqual(answer);
  expect(moments).toContain('hit-finished');

  expect(answer).toMatchObject({
    kind: 'played',
    lifeMilli: 230_000,
    chargedMs: 5501,
    xpChange: 135,
    damage: [{ by: 'avatar', from: 'jab', lostMilli: 90_000 }],
  });
});

test.each([
  ['bear', 'weapon', 'bear', 'weapon'],
  ['avatar', 'weapon', 'enemy/avatar', 'weapon'],
])(
  'it splits the damage of an enemy %s with the skill %s by who did it',
  (enemy, skill, by, from) => {
    const ctx = setupTest();
    const content = ctx.buildDen(enemy, skill);
    const playFight = createFighter(ctx.stinging, { ...ctx.setup, content, pool: 'den' });

    expect(playFight(ctx.seed)).toMatchObject({
      kind: 'played',
      damage: [
        { by, from, lostMilli: 40_000 },
        { by, from: 'fight', lostMilli: 4000 },
        { by: 'avatar', from: 'weapon', lostMilli: 60_000 },
      ],
      drops: [],
    });
  },
);

test('it plays content that names a registered craft', () => {
  const ctx = setupTest();
  const schema = buildContentSchema(statNames, ['crafting']);

  const sharpen = {
    name: 'crafting/sharpen',
    title: 'Sharpen',
    fits: ['sword'],
    price: [{ name: 'wolf-claw', amount: 5 }],
    change: { kind: 'add', affixes: ['keen'] },
  };

  const content = schema.parse(
    { ...ctx.content, items: { ...ctx.content.items, crafts: [sharpen] } },
    { jitless: true },
  );

  expect(createFighter(rules, { ...ctx.setup, content })(ctx.seed)).toMatchObject({
    kind: 'played',
    xpChange: 45,
  });
});

test('it leaves out a drop that needs a mark', () => {
  const ctx = setupTest();

  const content = buildContent({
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
  });

  expect(createFighter(rules, { ...ctx.setup, content })(ctx.seed)).toMatchObject({
    kind: 'played',
    drops: [],
  });
});

test('it plays enemies that keep arriving, and adds up what each of them did', () => {
  const ctx = setupTest();

  const content = buildContent({
    ...ctx.content,
    activities: [
      {
        id: 'holdout',
        title: 'Hold out',
        maximumMs: 6000,
        startCostMs: 0,
        stages: [{ kind: 'arrivals', everyMs: 2000, lastsMs: 6000 }],
      },
    ],
  });

  const arrivals: Array<number> = [];
  const playFight = createFighter(rules, { ...ctx.setup, content, activity: 'holdout' });

  const answer = playFight(ctx.seed, (moment) => {
    if (moment.kind === 'enemies-arrived') {
      arrivals.push(moment.atUs);
    }
  });

  expect(arrivals).toStrictEqual([0, 2_000_000, 4_000_000]);

  expect(answer).toMatchObject({
    kind: 'played',
    outcome: { end: 'won', atMs: 6000, total: { xp: 30, drops: [{ enemy: 'wolf', count: 3 }] } },
    damage: [
      { by: 'wolf', from: 'weapon', lostMilli: 30_000 },
      { by: 'avatar', from: 'weapon', lostMilli: 45_000 },
    ],
  });
});

test('it charges the chosen activity for a fight that runs out of time', () => {
  const ctx = setupTest();
  const short = { ...ctx.content.activities[0], id: 'short', maximumMs: 100, startCostMs: 23 };

  const content = buildContent({
    ...ctx.content,
    activities: [...ctx.content.activities, short],
  });

  expect(
    createFighter(rules, { ...ctx.setup, content, activity: 'short' })(ctx.seed),
  ).toMatchObject({
    kind: 'played',
    chargedMs: 123,
    xpChange: -5,
    outcome: { end: 'defeated', cause: 'time-limit' },
  });
});

test('it counts the damage that was done when a listener rewrites its copy of the hit', () => {
  const ctx = setupTest();
  const playFight = createFighter(rules, ctx.setup);

  const rewritten = playFight(ctx.seed, (moment) => {
    if (moment.kind === 'hit-finished') {
      Object.assign(moment.lost, { lostMilli: 0 });
    }
  });

  expect(rewritten).toStrictEqual(playFight(ctx.seed));
});

test('it refuses a build that loses all its life to its lines', () => {
  const ctx = setupTest();
  const lines = [{ stat: 'fight/life', amount: -200_000 }] as const;
  const build = { ...ctx.setup.build, lines };

  expect(createFighter(rules, { ...ctx.setup, build })(ctx.seed)).toStrictEqual({
    kind: 'refused',
    reason: 'The build must have one point of life.',
  });
});

test('it refuses skill numbers that the engine refuses', () => {
  const ctx = setupTest();
  const skills = [{ id: 'jab', leastMilli: 1, mostMilli: 1, attackMs: 0 }];

  expect(
    createFighter(rules, { ...ctx.setup, build: { ...ctx.setup.build, skills } })(ctx.seed),
  ).toStrictEqual({ kind: 'refused', reason: 'malformed' });
});

test('it plays every fight through the encounter and the stage of the rules file', async () => {
  const ctx = setupTest();
  const inputs: Array<StageInput> = [];
  const moments: Array<string> = [];

  const watched: RulesFile = {
    ...rules,
    createStage(input, options) {
      inputs.push(structuredClone(input));

      return rules.createStage(input, options);
    },
  };

  const pinned: unknown = await Bun.file(new URL('fight-14.json', import.meta.url)).json();

  const playFight = createFighter(watched, {
    ...ctx.setup,
    content: buildContent(buildWoodsContent()),
  });

  const answer = playFight(buildFightSeed('1', 14), (moment) => {
    moments.push(JSON.stringify(moment));
  });

  expect(inputs).toStrictEqual([expect.objectContaining({ seed: buildFightSeed('1', 14) })]);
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
