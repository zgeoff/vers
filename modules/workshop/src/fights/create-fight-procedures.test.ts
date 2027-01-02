import { expect, test } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import invariant from 'tiny-invariant';
import { buildWoodsContent } from '../test-utils/build-woods-content';
import { createFightProcedures } from './create-fight-procedures';

function setupTest() {
  const content = buildWoodsContent();

  const fight = createRouterClient(
    createFightProcedures({ commit: null, rulesHash: 'a'.repeat(64) }),
  );

  const input = { content, build: { level: 1 }, pool: 'woods', difficulty: 1 };

  return { content, fight, input };
}

test('it plays one thousand fights by default and lists numbers to replay', async () => {
  const ctx = setupTest();

  const play = await ctx.fight.play(ctx.input);

  expect(play.ran).toStrictEqual({
    command: 'fight play',
    input: {
      build: { level: 1, intoLevelPercent: 50, worn: {}, lines: [] },
      activity: 'map-fight',
      stage: 1,
      difficulty: 1,
      pool: 'woods',
      fights: 1000,
      seed: '1',
    },
    commit: null,
    rulesHash: 'a'.repeat(64),
    contentHashes: [expect.stringMatching(/^[0-9a-f]{64}$/u)],
  });

  expect(play.ends).toStrictEqual({ won: 703, death: 297, 'time-limit': 0, 'event-limit': 0 });
  expect(play.lookAt).toStrictEqual({ won: [0, 1, 2], lost: [14, 17, 18] });
});

test('it shows a clear loss of wins after doubling the wolf life', async () => {
  const ctx = setupTest();
  const encounter = structuredClone(ctx.content.encounter);

  for (const wolf of encounter.archetypes) {
    wolf.baseLife *= 2;
  }

  const secondContent = { ...ctx.content, encounter };

  const answer = await ctx.fight.compare({ ...ctx.input, secondContent });

  expect(answer.changes).toContainEqual(
    expect.objectContaining({ figure: 'wonPercent', verdict: 'lower' }),
  );

  expect(answer.onlyFirstWon.fights).toHaveLength(5);
  expect(answer.onlySecondWon).toStrictEqual({ count: 0, fights: [] });
});

test('it wins more fights with a worn sword after a change doubles its damage', async () => {
  const ctx = setupTest();
  const items = structuredClone(ctx.content.items);

  for (const line of items.bases.flatMap((base) => base.lines)) {
    line.amount *= 2;
  }

  const answer = await ctx.fight.compare({
    ...ctx.input,
    difficulty: 3,
    build: { level: 1, worn: { weapon: { base: 'rusty-sword' } } },
    secondContent: { ...ctx.content, items },
  });

  expect(answer.changes).toContainEqual(
    expect.objectContaining({ figure: 'wonPercent', verdict: 'higher' }),
  );
});

test('it gives a worn item the lines of its base, and of each affix at the middle of its range', async () => {
  const ctx = setupTest();
  const worn = { 'body-armour': { base: 'leather-vest', affixes: ['sturdy'] } };

  // the vest gives 5,000, and the affix gives from 1,000 to 10,000
  const lines = [{ stat: 'fight/life', amount: 10_500 }];

  const answer = await ctx.fight.compare({
    ...ctx.input,
    fights: 100,
    build: { level: 1, worn },
    secondBuild: { level: 1, lines },
  });

  const bare = await ctx.fight.play({ ...ctx.input, fights: 100 });

  expect(answer.second).toStrictEqual(answer.first);
  expect(answer.first.lifeLeftPercent).not.toStrictEqual(bare.figures.lifeLeftPercent);
});

test.each([
  [{ ring: { base: 'rusty-sword' } }, ['build', 'worn', 'ring'], 'weapon, body-armour'],
  [{ weapon: { base: 'axe' } }, ['build', 'worn', 'weapon', 'base'], 'rusty-sword'],
  [{ weapon: { base: 'leather-vest' } }, ['build', 'worn', 'weapon', 'base'], 'rusty-sword'],
  [
    { weapon: { base: 'rusty-sword', affixes: ['keen', 'blunt'] } },
    ['build', 'worn', 'weapon', 'affixes', 1],
    'keen, sturdy',
  ],
])('it refuses to wear %j, and names what the content has', async (worn, path, names) => {
  const ctx = setupTest();

  await expect(ctx.fight.play({ ...ctx.input, build: { level: 1, worn } })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
    data: { issues: [{ path, message: expect.toEndWith(names) }] },
  });
});

test('it reports no change for equal copies of content with reordered keys', async () => {
  const ctx = setupTest();
  const { drops, ...rest } = structuredClone(ctx.content);

  const answer = await ctx.fight.compare({
    ...ctx.input,
    fights: 100,
    secondContent: { drops, ...rest },
  });

  expect(answer.second).toStrictEqual(answer.first);
  expect(answer.ran.contentHashes[0]).toBe(answer.ran.contentHashes[1]);

  expect(answer.changes.map((change) => change.verdict)).toStrictEqual(
    answer.changes.map(() => 'no-clear-change'),
  );
});

test('it bounds win share and drop rate when every fight times out', async () => {
  const ctx = setupTest();

  const document = {
    ...ctx.content,
    activities: ctx.content.activities.slice(0, 1).map((activity) => {
      const stages = activity.stages;

      return { id: 'short', title: 'Short', startCostMs: 990, maximumMs: 10, stages };
    }),
  };

  const answer = await ctx.fight.play({ ...ctx.input, content: document, fights: 100 });

  expect(answer.ends).toStrictEqual({ death: 0, 'time-limit': 100, 'event-limit': 0, won: 0 });

  expect(answer.figures).toStrictEqual({
    wonPercent: { value: 0, margin: 3 },
    dropsPerHour: { value: 0, margin: 108 },
    xpPerHour: { value: null, reason: expect.any(String) },
    secondsToWin: { value: null, reason: expect.any(String) },
    lifeLeftPercent: { value: null, reason: expect.any(String) },
    damagePerFight: [],
  });
});

test('it accounts for the last point lost in a numbered defeat', async () => {
  const ctx = setupTest();

  const play = await ctx.fight.play({ ...ctx.input, fights: 100 });

  const [fight] = play.lookAt.lost;

  invariant(fight !== undefined);

  const answer = await ctx.fight.explain({ ...ctx.input, fight, moments: 10_000 });

  const taken = answer.moments.flatMap((moment) =>
    (moment.kind === 'hit-finished' && moment.hit.to === 'avatar-0') ||
    (moment.kind === 'hurt' && moment.to === 'avatar-0')
      ? [moment.lost.points]
      : [],
  );

  expect({
    end: answer.end,
    omitted: answer.momentsLeftOut,
    left: answer.lifeLeft,
    total: taken.reduce((sum, points) => sum + points, 0),
  }).toStrictEqual({ end: 'death', omitted: 0, left: 0, total: 200 });
});

test('it plays an activity where wolves keep arriving for one minute', async () => {
  const ctx = setupTest();

  const answer = await ctx.fight.explain({
    ...ctx.input,
    activity: 'map-holdout',
    build: { level: 1, lines: [{ stat: 'fight/life', amount: 1_000_000 }] },
    fight: 0,
  });

  expect({
    end: answer.end,
    seconds: answer.seconds,
    arrivals: answer.arrivals.map((arrival) => [arrival.group, arrival.atSeconds]),
  }).toStrictEqual({
    end: 'won',
    seconds: 60,
    arrivals: Array.from({ length: 15 }, (_, index) => [index, index * 4]),
  });
});

test('it plays the stage of a run that the call names, and refuses one that the run lacks', async () => {
  const ctx = setupTest();
  const wave = { kind: 'waves', waveSizeMin: 1, waveSizeMax: 1 };

  const stages = [
    { ...wave, waveCountMin: 1, waveCountMax: 1 },
    { ...wave, waveCountMin: 3, waveCountMax: 3 },
  ];

  const activities = [{ ...ctx.content.activities[0], stages }];
  const input = { ...ctx.input, content: { ...ctx.content, activities }, fight: 0 };

  const answers = await Promise.all([1, 2].map((stage) => ctx.fight.explain({ ...input, stage })));

  expect(answers.map((answer) => answer.arrivals.length)).toStrictEqual([1, 3]);

  await expect(ctx.fight.explain({ ...input, stage: 3 })).rejects.toMatchObject({
    code: 'STAGE_UNKNOWN',
    data: { stages: 2 },
  });
});

test('it keeps only the requested tail without losing arrivals and damage totals', async () => {
  const ctx = setupTest();

  const input = {
    ...ctx.input,
    difficulty: 2,
    build: {
      level: 5,
      intoLevelPercent: 10,
      lines: [{ stat: 'fight/life', amount: 50_000 }],
      skills: [{ id: 'jab', leastMilli: 30_000, mostMilli: 30_000, attackMs: 1200 }],
    },
  };

  const full = await ctx.fight.explain({ ...input, fight: 417, moments: 10_000 });
  const short = await ctx.fight.explain({ ...input, fight: 417, moments: 2 });

  expect(short).toStrictEqual({
    ...full,
    ran: { ...full.ran, input: { ...full.ran.input, moments: 2 } },
    moments: full.moments.slice(-2),
    momentsLeftOut: full.moments.length - 2,
  });
});

test('it withholds comparisons of winning figures when neither build won', async () => {
  const ctx = setupTest();

  const document = {
    ...ctx.content,
    activities: ctx.content.activities.slice(0, 1).map((activity) => {
      const stages = activity.stages;

      return { id: 'short', title: 'Short', startCostMs: 990, maximumMs: 10, stages };
    }),
  };

  const answer = await ctx.fight.compare({
    ...ctx.input,
    content: document,
    fights: 100,
    secondBuild: { level: 2 },
  });

  expect(answer.bothWon).toBe(0);

  for (const figure of ['secondsToWin', 'lifeLeftPercent']) {
    expect(answer.changes).toContainEqual(
      expect.objectContaining({ figure, verdict: 'too-little-to-say' }),
    );
  }
});

test('it refuses a rare enemy with no life even when no fight rolled that enemy', async () => {
  const ctx = setupTest();
  const [wolf] = ctx.content.encounter.archetypes;

  invariant(wolf);

  const rare = { ...wolf, id: 'rare', lines: [{ stat: 'fight/life', amount: -15_000 }] };

  const encounter = {
    ...ctx.content.encounter,
    archetypes: [wolf, rare],
    pools: [
      {
        id: 'woods',
        entries: [
          { archetypeID: 'wolf', weight: 1_000_000 },
          { archetypeID: 'rare', weight: 1 },
        ],
      },
    ],
  };

  await expect(
    ctx.fight.play({ ...ctx.input, content: { ...ctx.content, encounter }, fights: 100 }),
  ).rejects.toMatchObject({ code: 'FIGHT_REFUSED' });
});

test('it explains every moment of the original woods fight 14', async () => {
  const ctx = setupTest();

  const answer = await ctx.fight.explain({
    ...ctx.input,
    activity: 'map-fight',
    seed: '1',
    build: { level: 1, intoLevelPercent: 50, lines: [] },
    fight: 14,
    moments: 10_000,
  });

  expect(answer.momentsLeftOut).toBe(0);
  expect(answer.moments).toHaveLength(73);

  expect(new Bun.CryptoHasher('sha256').update(JSON.stringify(answer.moments)).digest('hex')).toBe(
    'c5f5138abb179846fc3a911f882210a8ecbf4d5ed838f62695d80271026e985e',
  );
});

test('it shows fewer wins as a wolf gains life, and each point equals play', async () => {
  const ctx = setupTest();
  const path = 'encounter.archetypes.wolf.baseLife';

  const sweep = await ctx.fight.sweep({
    ...ctx.input,
    fights: 200,
    change: { path, from: 10, to: 30, steps: 3 },
  });

  const [wolf] = ctx.content.encounter.archetypes;

  const plays = await Promise.all(
    [10, 20, 30].map(async (baseLife) => {
      const encounter = { ...ctx.content.encounter, archetypes: [{ ...wolf, baseLife }] };
      const input = { ...ctx.input, fights: 200, content: { ...ctx.content, encounter } };

      const play = await ctx.fight.play(input);

      return { value: baseLife, figures: play.figures };
    }),
  );

  const wins = sweep.points.map((point) => point.figures.wonPercent.value ?? 0);

  expect(sweep.points).toStrictEqual(plays);
  expect(wins).toStrictEqual(wins.toSorted((left, right) => right - left));
  expect(wins.at(-1)).toBeLessThan(wins[0] ?? 0);
  expect(sweep.ran.input).toMatchObject({ change: { path, from: 10, to: 30, steps: 3 } });
});

test('it sweeps a number of the build that takes its default value', async () => {
  const ctx = setupTest();

  const sweep = await ctx.fight.sweep({
    ...ctx.input,
    fights: 100,
    change: { path: 'build.intoLevelPercent', from: 0, to: 1, steps: 20 },
  });

  expect(sweep.points.map((point) => point.value)).toStrictEqual([0, 1]);
});

test('it sweeps away from a number that no fight can use', async () => {
  const ctx = setupTest();
  const [wolf] = ctx.content.encounter.archetypes;
  const lines = [{ stat: 'fight/life', amount: -15_000 }];
  const encounter = { ...ctx.content.encounter, archetypes: [{ ...wolf, lines }] };

  const sweep = await ctx.fight.sweep({
    ...ctx.input,
    content: { ...ctx.content, encounter },
    fights: 100,
    change: { path: 'encounter.archetypes.wolf.baseLife', from: 20, to: 21, steps: 2 },
  });

  expect(sweep.points.map((point) => point.figures.wonPercent)).toStrictEqual([
    { value: 74, margin: expect.any(Number) },
    { value: 74, margin: expect.any(Number) },
  ]);
});

test('it refuses broken content before it asks for a second side', async () => {
  const ctx = setupTest();

  await expect(ctx.fight.compare({ ...ctx.input, content: {} })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
});

test('it names the closest numbers when a sweep asks for one that is missing', async () => {
  const ctx = setupTest();
  const change = { path: 'encounter.archetypes.wolf.life', from: 1, to: 2, steps: 2 };

  await expect(ctx.fight.sweep({ ...ctx.input, change })).rejects.toMatchObject({
    code: 'CHANGE_UNKNOWN',
    data: { paths: expect.toIncludeAllMembers(['encounter.archetypes.wolf.baseLife']) },
  });
});

test.each([
  ['encounter.archetypes.wolf.baseLife', ['content', 'encounter', 'archetypes', 0, 'baseLife']],
  ['build.level', ['change']],
])('it refuses a sweep of %s below its lowest value', async (path, issuePath) => {
  const ctx = setupTest();
  const change = { path, from: 0, to: 4, steps: 2 };

  await expect(ctx.fight.sweep({ ...ctx.input, fights: 100, change })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
    data: { issues: [{ path: issuePath, message: expect.any(String) }] },
  });
});

test('it names the side with the wrong content in a comparison', async () => {
  const ctx = setupTest();
  const secondContent = { ...ctx.content, extra: true };

  await expect(ctx.fight.compare({ ...ctx.input, secondContent })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
    data: { issues: [{ path: ['secondContent'] }] },
  });
});

test('it bundles the workshop router for a browser without Bun or Node', async () => {
  const bundle = await Bun.build({
    entrypoints: [import.meta.resolve('../create-workshop-router.ts').replace('file://', '')],
    target: 'browser',
  });

  expect(bundle.outputs).toHaveLength(1);
});
