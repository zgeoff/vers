import { expect, test } from 'bun:test';
import { buildFightRoll, createRNG } from '@vers/rolls';
import invariant from 'tiny-invariant';
import { createFight } from './create-fight';
import { buildExampleFight, createStage, defineEffect } from './index';
import type { FightMoment, StageInput } from './types';

function setupTest() {
  const input = buildExampleFight({
    name: 'one wolf',
    avatar: [],
    encounter: { kind: 'waves', groups: [[{ kind: 'wolf', lines: [] }]] },
  }).input;

  const [avatar] = input.avatars;
  const wolf = input.encounter.groups[0]?.[0];

  invariant(avatar && wolf);

  const moments: Array<FightMoment> = [];

  const options = {
    onMoment: (moment: FightMoment) => {
      moments.push(moment);
    },
  };

  return { avatar, wolf, input, moments, options };
}

test('it shows both ready times before the first advance without notifying a listener', () => {
  const ctx = setupTest();
  const stage = createStage([], ctx.input, ctx.options);

  expect({
    next: stage.readSnapshot().fighters.map((fighter) => fighter.next),
    moments: ctx.moments,
  }).toStrictEqual({
    next: [
      { skillID: 'weapon', progressPerMille: 0, readyAtMs: 1000 },
      { skillID: 'weapon', progressPerMille: 0, readyAtMs: 1000 },
    ],
    moments: [],
  });
});

test('it hashes the win in one step and cannot play the end twice', () => {
  const ctx = setupTest();
  const run = createFight([], ctx.input);
  const stage = run.stage;
  const work = run.work;
  const steps = stage.advance(20_000);

  const total = {
    xp: 1,
    drops: [{ enemy: 'wolf', count: 1 }],
    figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
  } as const;

  expect({ steps, outcome: stage.readOutcome(), later: stage.advance(30_000), work }).toStrictEqual(
    {
      steps: [
        {
          atMs: 10_001,
          result: '680cbb2fa795e957e7ab58b50749ef94262819fbc5a9621a7195699d778a5f97',
        },
      ],
      outcome: { atMs: 10_001, end: 'won', cause: null, total },
      later: [],
      work: { entries: 60, calls: 0, sequences: 2 },
    },
  );
});

test('it counts the enemies left over the whole run, and says how a won run ended', () => {
  const ctx = setupTest();
  const waves = { ...ctx.input.encounter, groups: [[ctx.wolf], [ctx.wolf, ctx.wolf]] };

  const strong = {
    ...ctx.avatar.build,
    skills: [{ id: 'strike', leastMilli: 100_000, mostMilli: 100_000, attackMs: 1000 }],
  } as const;

  const stage = createStage([], {
    ...ctx.input,
    avatars: [{ ...ctx.avatar, build: strong }],
    encounter: waves,
  });

  const start = stage.readSnapshot().encounter;

  stage.advance(1500);

  const second = stage.readSnapshot().encounter;

  stage.advance(20_000);

  expect([start, second, stage.readSnapshot().encounter]).toStrictEqual([
    { progress: '0 of 2 waves cleared', enemiesLeft: 3, win: null },
    { progress: '1 of 2 waves cleared', enemiesLeft: 2, win: null },
    { progress: '2 of 2 waves cleared', enemiesLeft: 0, win: 'Every wave is down' },
  ]);
});

test('it shows partial progress, starting life and additive damage without rewinding', () => {
  const ctx = setupTest();

  const build = {
    ...ctx.avatar.build,
    lines: [
      ...ctx.avatar.build.lines,
      { stat: 'fight/damage', amount: 40 },
      { stat: 'fight/damage', amount: -5 },
    ],
    skills: [
      { id: 'first', leastMilli: 500, mostMilli: 500, attackMs: 100 },
      { id: 'second', leastMilli: 100, mostMilli: 100, attackMs: 200 },
    ],
  } as const;

  const stage = createStage(
    [],
    { ...ctx.input, avatars: [{ build, condition: { lifeMilli: 500 } }] },
    ctx.options,
  );

  stage.advance(400);
  stage.advance(250);

  expect({
    snapshot: stage.readSnapshot(),
    hits: ctx.moments
      .filter((moment) => moment.kind === 'hit-finished')
      .map((moment) => [moment.atUs, moment.hit.skill, moment.hit.damageMilli]),
  }).toStrictEqual({
    snapshot: {
      atMs: 400,
      encounter: { progress: '0 of 1 waves cleared', enemiesLeft: 1, win: null },
      total: { xp: 0, drops: [], figures: [] },
      fighters: [
        {
          id: 'avatar-0',
          kind: 'avatar',
          level: 1,
          lifeMilli: 500,
          maxLifeMilli: 100_000,
          effects: [],
          next: { skillID: 'second', progressPerMille: 0, readyAtMs: 600 },
        },
        {
          id: 'group-0-enemy-0',
          kind: 'wolf',
          level: 1,
          lifeMilli: 98_795,
          maxLifeMilli: 100_000,
          effects: [],
          next: { skillID: 'weapon', progressPerMille: 400, readyAtMs: 1000 },
        },
      ],
    },
    hits: [
      [100_000, 'first', 535],
      [300_000, 'second', 135],
      [400_000, 'first', 535],
    ],
  });
});

test('it rolls each blow within its skill from the named sequence, whatever else strikes', () => {
  const ctx = setupTest();
  const swing = { id: 'weapon', leastMilli: 10_000, mostMilli: 20_000, attackMs: 1000 };

  const avatar = {
    ...ctx.avatar,
    build: {
      ...ctx.avatar.build,
      lines: [...ctx.avatar.build.lines, { stat: 'fight/damage', amount: 500 }],
      skills: [swing, { ...swing, id: 'other', attackMs: 100 }],
    },
  } as const;

  const stage = createStage([], { ...ctx.input, avatars: [avatar] }, ctx.options);

  const sequence = createRNG(
    buildFightRoll(ctx.input.seed, {
      sourceID: 'avatar-0',
      skillID: 'weapon',
      effectID: 'none',
      targetID: 'group-0-enemy-0',
      rollName: 'damage',
    }),
  );

  stage.advance(3200);

  const blows = ctx.moments.flatMap((moment) =>
    moment.kind === 'hit-finished' && moment.hit.by === 'avatar-0' && moment.hit.skill === 'weapon'
      ? [moment.hit.damageMilli]
      : [],
  );

  expect(blows).toStrictEqual([
    sequence.getInt(10_000, 20_000) + 500,
    sequence.getInt(10_000, 20_000) + 500,
    sequence.getInt(10_000, 20_000) + 500,
  ]);
});

test('it clamps negative life to one point and negative damage to zero', () => {
  const ctx = setupTest();

  const stage = createStage([], {
    ...ctx.input,
    encounter: {
      kind: 'waves',
      groups: [[{ ...ctx.wolf, lines: [{ stat: 'fight/life', amount: -1 }] }]],
    },
    avatars: [
      {
        ...ctx.avatar,
        build: {
          ...ctx.avatar.build,
          lines: [...ctx.avatar.build.lines, { stat: 'fight/damage', amount: -99_999 }],
        },
      },
    ],
  });

  stage.advance(1000);

  expect(stage.readSnapshot().fighters.map((fighter) => fighter.lifeMilli)).toStrictEqual([
    90_000, 1000,
  ]);
});

test('it alternates 1700 ms and 900 ms skills exactly for two hours', () => {
  const ctx = setupTest();

  const stage = createStage(
    [],
    {
      ...ctx.input,
      maximumMs: 7_200_000,
      avatars: [
        {
          ...ctx.avatar,
          build: {
            ...ctx.avatar.build,
            skills: [
              { id: 'first', leastMilli: 0, mostMilli: 0, attackMs: 1700 },
              { id: 'second', leastMilli: 0, mostMilli: 0, attackMs: 900 },
            ],
          },
        },
      ],
      encounter: {
        kind: 'waves',
        groups: [
          [
            {
              ...ctx.wolf,
              skills: [{ id: 'wait', leastMilli: 0, mostMilli: 0, attackMs: 7_200_000 }],
            },
          ],
        ],
      },
    },
    ctx.options,
  );

  stage.advance(7_200_000);

  const skills = ctx.moments.filter(
    (moment) => moment.kind === 'skill-used' && moment.by === 'avatar-0',
  );

  expect([
    skills.filter((moment) => moment.kind === 'skill-used' && moment.skill === 'first').length,
    skills.filter((moment) => moment.kind === 'skill-used' && moment.skill === 'second').length,
  ]).toStrictEqual([2769, 2769]);
});

test('it retargets the second avatar and hashes both lives on defeat', () => {
  const ctx = setupTest();

  const avatar = {
    ...ctx.avatar,
    build: {
      ...ctx.avatar.build,
      skills: [{ id: 'weak', leastMilli: 0, mostMilli: 0, attackMs: 1000 }],
    },
  };

  const stage = createStage([], { ...ctx.input, avatars: [avatar, avatar] }, ctx.options);
  const steps = stage.advance(30_000);

  expect({
    steps,
    targets: ctx.moments
      .filter((moment) => moment.kind === 'hit-finished')
      .filter((moment) => moment.hit.by === 'group-0-enemy-0')
      .map((moment) => moment.hit.to),
    cause: stage.readOutcome().cause,
  }).toStrictEqual({
    steps: [
      { atMs: 20_001, result: 'be9ff744c714f3da8bf96f3b36fa259dc44385e72cffce85a845ff0dbbd98251' },
    ],
    targets: [
      ...Array.from({ length: 10 }, () => 'avatar-0'),
      ...Array.from({ length: 10 }, () => 'avatar-1'),
    ],
    cause: 'death',
  });
});

test.each([1, 2])('it bounds the work of %i fighters attacking every 25 ms', (count) => {
  const ctx = setupTest();
  const skills = [{ id: 'fast', attackMs: 25, leastMilli: 0, mostMilli: 0 }];

  const run = createFight([], {
    ...ctx.input,
    maximumMs: 7_200_000,
    avatars: [{ ...ctx.avatar, build: { ...ctx.avatar.build, skills } }],
    encounter: {
      kind: 'waves',
      groups: [
        [
          {
            ...ctx.wolf,
            skills:
              count === 2
                ? skills
                : [{ id: 'slow', attackMs: 7_200_000, leastMilli: 0, mostMilli: 0 }],
          },
        ],
      ],
    },
  });

  run.stage.advance(7_200_000);

  expect({ work: run.work, cause: run.stage.readOutcome().cause }).toStrictEqual({
    work: { entries: count === 2 ? 1_000_000 : 864_005, calls: 0, sequences: 2 },
    cause: count === 2 ? 'event-limit' : 'time-limit',
  });
});

test.each([
  { waves: 1, blast: false, end: 'won', cause: null },
  { waves: 2, blast: false, end: 'defeated', cause: 'time-limit' },
  { waves: 1, blast: true, end: 'defeated', cause: 'death' },
])('it resolves deaths before the deadline with %j', (scenario) => {
  const waves = scenario.waves;
  const blast = scenario.blast;
  const end = scenario.end;
  const cause = scenario.cause;
  const ctx = setupTest();

  const effect = defineEffect({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) =>
      blast && event.kind === 'died' && event.who === view.self && event.by === 'avatar-0'
        ? { state, moves: [{ kind: 'hurt', by: view.self, to: event.by, amountMilli: 100_000 }] }
        : null,
  });

  const wolf = { ...ctx.wolf, lines: [] };

  const stage = createStage(
    [effect],
    {
      ...ctx.input,
      maximumMs: 1000,
      encounter: { kind: 'waves', groups: Array.from({ length: waves }, () => [wolf]) },
    },
    ctx.options,
  );

  stage.advance(2000);

  const total = {
    xp: 1,
    drops: [{ enemy: 'wolf', count: 1 }],
    figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
  } as const;

  expect(stage.readOutcome()).toStrictEqual({ end, cause, atMs: 1000, total });
});

test('it carries life but restarts skills at the microsecond the next wave arrives', () => {
  const ctx = setupTest();
  const wolf = { ...ctx.wolf, lines: [] };

  const stage = createStage(
    [],
    { ...ctx.input, encounter: { kind: 'waves', groups: [[wolf], [wolf]] } },
    ctx.options,
  );

  stage.advance(3000);

  expect(
    ctx.moments
      .filter((moment) => moment.kind === 'skill-used' || moment.kind === 'enemies-arrived')
      .map((moment) => [moment.atUs, moment.kind]),
  ).toStrictEqual([
    [0, 'enemies-arrived'],
    [1_000_000, 'skill-used'],
    [1_000_001, 'enemies-arrived'],
    [2_000_001, 'skill-used'],
  ]);
});

test('it gives the listener detached hits', () => {
  const ctx = setupTest();

  const stage = createStage([], ctx.input, {
    onMoment: (moment) => {
      if (moment.kind === 'hit-finished') {
        Object.assign(moment.hit, { by: 'other' });
      }
    },
  });

  expect(stage.advance(11_000).at(-1)?.result).toBe(
    '680cbb2fa795e957e7ab58b50749ef94262819fbc5a9621a7195699d778a5f97',
  );
});

test('it stops at a deadline clear before the next wave can answer', () => {
  const ctx = setupTest();
  const wolf = { ...ctx.wolf, lines: [] };

  const effect = defineEffect({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'enemies-arrived' && event.group === 1 && view.self === 'avatar-0'
        ? {
            state,
            moves: [{ kind: 'hurt', by: view.self, to: 'group-1-enemy-0', amountMilli: 10_000 }],
          }
        : null,
  });

  const stage = createStage(
    [effect],
    {
      ...ctx.input,
      maximumMs: 1000,
      encounter: { kind: 'waves', groups: [[wolf], [wolf]] },
    },
    ctx.options,
  );

  const steps = stage.advance(1000);

  expect({
    steps: steps.map((step) => step.atMs),
    cause: stage.readOutcome().cause,
    arrivals: ctx.moments.filter((moment) => moment.kind === 'enemies-arrived').length,
  }).toStrictEqual({ steps: [1000], cause: 'time-limit', arrivals: 1 });
});

test('it ignores a nested advance while a listener observes a lethal swing', () => {
  const ctx = setupTest();

  const input: StageInput = {
    ...ctx.input,
    encounter: { kind: 'waves', groups: [[{ ...ctx.wolf, lines: [] }]] },
  };

  const plain = createStage([], input);
  let nested = false;

  const stage = createStage([], input, {
    onMoment: (moment) => {
      if (!nested && moment.kind === 'skill-used') {
        nested = true;

        stage.advance(2000);
      }
    },
  });

  const expected = plain.advance(2000);

  expect(stage.advance(2000)).toStrictEqual(expected);
  expect(stage.readOutcome()).toStrictEqual(plain.readOutcome());
  expect(stage.readSnapshot()).toStrictEqual(plain.readSnapshot());
});

test('it finishes a lethal hit before propagating the listener error', () => {
  const ctx = setupTest();

  const input: StageInput = {
    ...ctx.input,
    encounter: { kind: 'waves', groups: [[{ ...ctx.wolf, lines: [] }]] },
  };

  const plain = createStage([], input);

  const stage = createStage([], input, {
    onMoment: (moment) => {
      if (moment.kind === 'hit-finished') {
        throw new Error('listener');
      }
    },
  });

  expect(() => stage.advance(1000)).toThrow('listener');
  expect(stage.advance(2000)).toStrictEqual(plain.advance(2000));
  expect(stage.readOutcome()).toStrictEqual(plain.readOutcome());
  expect(stage.readSnapshot()).toStrictEqual(plain.readSnapshot());
});

test('it propagates a listener error from advance', () => {
  const ctx = setupTest();

  const stage = createStage([], ctx.input, {
    onMoment: () => {
      throw new Error('listener');
    },
  });

  expect(() => stage.advance(1000)).toThrow('listener');
});

test.each([
  { maximumMs: 7_200_001 },
  { maximumMs: 0 },
  { maximumMs: 2.5 },
  { seed: 'bad' },
  { avatars: [] },
  { encounter: { kind: 'waves', groups: [] } },
  { encounter: { kind: 'waves', groups: [[]] } },
] satisfies Array<Partial<StageInput>>)('it rejects an invalid stage %j', (override) => {
  const ctx = setupTest();

  expect(() => createStage([], { ...ctx.input, ...override })).toThrow();
});

test.each([
  { attackMs: 24 },
  { attackMs: 7_200_001 },
  { leastMilli: -1 },
  { leastMilli: 0.5, mostMilli: 1 },
  { leastMilli: 2, mostMilli: 1 },
  { mostMilli: 1_000_000_000_001 },
  { attackMs: 25.5 },
  { id: 'none' },
  { id: 'bad|id' },
])('it rejects an invalid skill in a later wave %j', (override) => {
  const ctx = setupTest();
  const skill = { id: 'weapon', attackMs: 25, leastMilli: 0, mostMilli: 0, ...override };

  expect(() =>
    createStage([], {
      ...ctx.input,
      encounter: { kind: 'waves', groups: [[ctx.wolf], [{ ...ctx.wolf, skills: [skill] }]] },
    }),
  ).toThrow();
});

test.each([0, -1, 100_001, 0.5])('it refuses starting life %d', (lifeMilli) => {
  const ctx = setupTest();

  expect(() =>
    createStage([], {
      ...ctx.input,
      avatars: [{ build: ctx.avatar.build, condition: { lifeMilli } }],
    }),
  ).toThrow('Invalid starting life');
});

test.each(
  [[0.5], [-1_000_000_000_001], [1_000_000_000_000, 1], [-1_000_000_000_000, -1]].map(
    (amounts) => ({ amounts }),
  ),
)('it refuses invalid stat amounts and totals %j', (row) => {
  const ctx = setupTest();
  const lines = row.amounts.map((amount) => ({ stat: 'fight/damage', amount }) as const);

  expect(() =>
    createStage([], {
      ...ctx.input,
      encounter: { kind: 'waves', groups: [[{ ...ctx.wolf, lines }]] },
    }),
  ).toThrow();
});

test('it counts the XP, the drop and the figure of each kill in an unfinished wave', () => {
  const ctx = setupTest();
  const wolf = { ...ctx.wolf, lines: [] };

  const stage = createStage([], {
    ...ctx.input,
    encounter: { kind: 'waves', groups: [[wolf], [{ ...wolf, kind: 'alpha' }, wolf]] },
  });

  stage.advance(2001);

  expect(stage.readOutcome()).toStrictEqual({
    atMs: 2001,
    cause: null,
    end: 'running',
    total: {
      xp: 2,
      drops: [
        { enemy: 'alpha', count: 1 },
        { enemy: 'wolf', count: 1 },
      ],
      figures: [
        { name: 'fight/kills', subject: 'alpha', amount: 1 },
        { name: 'fight/kills', subject: 'wolf', amount: 1 },
      ],
    },
  });
});

test('it keeps its tally when a caller edits a returned one', () => {
  const ctx = setupTest();
  const stage = createStage([], ctx.input);

  stage.advance(11_000);

  const outcome = stage.readOutcome();

  Object.assign(outcome.total, { xp: 0 });
  Object.assign(outcome.total.drops[0] ?? {}, { count: 0 });

  expect(stage.readOutcome().total).toStrictEqual({
    xp: 1,
    drops: [{ enemy: 'wolf', count: 1 }],
    figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
  });
});

test('it retains an arrival after a listener error when an earlier advance does nothing', () => {
  const ctx = setupTest();
  const wolf = { ...ctx.wolf, lines: [] };

  const input: StageInput = {
    ...ctx.input,
    encounter: { kind: 'waves', groups: [[wolf], [wolf]] },
  };

  const plain = createStage([], input);

  const stage = createStage([], input, {
    onMoment: (moment) => {
      if (moment.kind === 'enemies-arrived' && moment.group === 1) {
        throw new Error('listener');
      }
    },
  });

  expect(() => stage.advance(1500)).toThrow('listener');
  expect(stage.advance(0)).toStrictEqual([]);
  expect(stage.advance(1500)).toStrictEqual(plain.advance(1500));
});
