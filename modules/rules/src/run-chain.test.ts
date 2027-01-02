import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { buildContentSchema } from './avatar/content/build-content-schema';
import { withWaves } from './avatar/test-utils/with-waves';
import * as rules from './index';
import { runChain } from './run-chain';
import { buildChains } from './test-utils/chains/build-chains';
import { runReplay } from './test-utils/chains/run-replay';

test.each([
  ['win', 45, 7501, true],
  ['starter', 35, 7501, true],
  ['lost-progress', 89, 7001, false],
  ['left-before-a-wave', 0, 5001, false],
  ['left-after-a-wave', 10, 6500, false],
  ['left-within-a-wave', 10, 6500, false],
  ['arrivals', 65, 14_000, true],
  ['arrivals-left', 20, 9500, false],
  ['arrivals-defeat', 63, 10_001, false],
  ['defeat', 54, 7001, false],
  ['level-gained', 125, 7501, true],
] as const)('it records the last state for %s', (name, xp, playedMs, isCleared) => {
  const input = buildChains().find((chain) => chain.name === name);

  if (!input) {
    throw new Error(name);
  }

  const last = runChain(rules, input).last;

  expect(last.core).toStrictEqual({ shape: 7, xp, playedMs, openStage: null, runBreak: null });

  expect(last.puts).toStrictEqual([
    { key: { kind: 'node', id: '0_0' }, value: { shape: 7, starts: 1, isCleared } },
  ]);
});

// A won stage pays 10 XP for each wolf and 25 for the win, and each stage waits five seconds. A defeat
// takes a tenth of the progress in the level.
test.each([
  {
    name: 'first-stage-won',
    core: {
      xp: 45,
      playedMs: 7501,
      runBreak: { activityID: 'map-fight', nodeID: '0_0', nextStage: 1 },
    },
    isCleared: false,
    drops: [{ enemy: 'wolf', count: 2 }],
    figures: [{ name: 'fight/kills', subject: 'wolf', amount: 2 }],
  },
  {
    name: 'run-won',
    core: { xp: 195, playedMs: 30_003, runBreak: null },
    isCleared: true,
    drops: [{ enemy: 'wolf', count: 6 }],
    figures: [{ name: 'fight/kills', subject: 'wolf', amount: 6 }],
  },
  {
    name: 'second-stage-lost',
    core: { xp: 40, playedMs: 13_502, runBreak: null },
    isCleared: false,
    drops: [],
    figures: [],
  },
  {
    name: 'second-stage-left',
    core: { xp: 55, playedMs: 14_001, runBreak: null },
    isCleared: false,
    drops: [{ enemy: 'wolf', count: 1 }],
    figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
  },
])('it keeps what $name earned, and where its run is', (row) => {
  const input = buildChains().find((chain) => chain.name === row.name);

  assert.ok(input);

  const last = runChain(rules, input).last;

  expect(last).toStrictEqual({
    core: { shape: 7, openStage: null, ...row.core },
    puts: [
      {
        key: { kind: 'node', id: '0_0' },
        value: { shape: 7, starts: 1, isCleared: row.isCleared },
      },
    ],
    pay: { marks: [], drops: row.drops, figures: row.figures },
  });
});

test('it opens the next stage as part of the run that is waiting, with no other start', () => {
  const input = buildChains().find((chain) => chain.name === 'run-won');

  assert.ok(input);

  const last = runChain(rules, { ...input, drafts: input.drafts.slice(0, 3) }).last;
  const core = rules.readCore(last.core);

  expect({
    id: core.openStage?.id,
    activityID: core.openStage?.activityID,
    runBreak: core.runBreak,
    puts: last.puts,
  }).toStrictEqual({
    id: '0_0:0:1',
    activityID: 'map-fight',
    runBreak: null,
    puts: [{ key: { kind: 'node', id: '0_0' }, value: { shape: 7, starts: 1, isCleared: false } }],
  });
});

test('it ends a run at a break for no pay, and the next start is another run', () => {
  const input = buildChains().find((chain) => chain.name === 'run-ended');

  assert.ok(input);

  const ended = runChain(rules, { ...input, drafts: input.drafts.slice(0, 3) }).last;
  const again = runChain(rules, input).last;

  expect([ended.core, ended.pay, again.core]).toStrictEqual([
    { shape: 7, xp: 45, playedMs: 7501, openStage: null, runBreak: null },
    null,
    {
      shape: 7,
      xp: 90,
      playedMs: 15_002,
      openStage: null,
      runBreak: { activityID: 'map-fight', nodeID: '0_0', nextStage: 1 },
    },
  ]);
});

test('it fights the next stage in the gear that the avatar took at the break', () => {
  const input = buildChains().find((chain) => chain.name === 'gear-at-a-break');

  assert.ok(input);

  const [first, second] = [1, 4].map(
    (drafts) =>
      rules.readCore(runChain(rules, { ...input, drafts: input.drafts.slice(0, drafts) }).last.core)
        .openStage,
  );

  const sword = `${'a'.repeat(64)}:7:rusty-sword`;

  expect({ first: first?.worn, second: second?.worn }).toStrictEqual({
    first: [],
    second: [{ itemID: sword, class: 'sword' }],
  });
});

test.each([
  ['start-at-a-break', 'run-at-break'],
  ['next-with-no-break', 'run-at-break'],
  ['next-with-no-break-in-gear', 'run-at-break'],
  ['end-with-no-break', 'run-at-break'],
  ['next-stage-gone', 'unknown-activity'],
] as const)('it refuses the last entry of %s as %s', (name, reason) => {
  const input = buildChains().find((chain) => chain.name === name);

  assert.ok(input);

  expect(runChain(rules, input).result.at(-1)).toStrictEqual({ refused: reason });
});

test.each([
  'malformed',
  'unknown-activity',
  'not-revealed',
  'not-reachable',
  'build-differs',
  'stage-not-open',
  'stage-version-differs',
  'stage-not-over',
])('it records the %s refusal', (reason) => {
  const input = buildChains().find(
    (chain) =>
      chain.name === reason || (reason === 'not-reachable' && chain.name === 'unreachable-node'),
  );

  if (!input) {
    throw new Error(reason);
  }

  expect(runChain(rules, input).result.at(-1)).toStrictEqual({ refused: reason });
});

test.each([
  ['wear-not-revealed', 'not-revealed'],
  ['wear-wrong-slot', 'malformed'],
  ['unknown-skill', 'malformed'],
  ['gear-differs', 'build-differs'],
  ['gear-not-revealed', 'not-revealed'],
  ['wear-lost-slot', 'malformed'],
  ['taken-out-of-a-lost-slot', 'malformed'],
] as const)('it refuses the last entry of %s as %s', (name, reason) => {
  const input = buildChains().find((chain) => chain.name === name);

  assert.ok(input);

  expect(runChain(rules, input).result.at(-1)).toStrictEqual({ refused: reason });
});

test('it refuses both choices under another version than the open stage has', () => {
  const input = buildChains().find((chain) => chain.name === 'choice-version-differs');

  assert.ok(input);

  expect(runChain(rules, input).result).toStrictEqual([
    { refused: 'stage-version-differs' },
    { refused: 'stage-version-differs' },
  ]);
});

test('it takes an item out of its old slot when content moved its class to another', () => {
  const input = buildChains().find((chain) => chain.name === 'wear-moved-class');

  assert.ok(input);

  const stage = rules.readCore(runChain(rules, input).last.core).openStage;

  expect(stage?.input.avatars[0]?.build.lines).toStrictEqual([
    { stat: 'fight/life', amount: 200_000 },
    { stat: 'fight/damage', amount: 1000 },
    { stat: 'fight/damage', amount: 2000 },
    { stat: 'fight/damage', amount: 739 },
  ]);
});

// two waves of one wolf, each with 32,000 life
test.each([
  // two hits of 16,739 a wolf, every 1,250 ms
  [
    'gear',
    { xp: 45, playedMs: 10_001 },
    1,
    {
      worn: {
        weapon: `${'a'.repeat(64)}:7:rusty-sword`,
        'body-armour': `${'a'.repeat(64)}:4:leather-vest`,
      },
      skillID: null,
    },
  ],

  // three hits of 15,000 a wolf to the end of the first fight, then one of 32,739 every 2,500 ms
  [
    'gear-during-a-fight',
    { xp: 90, playedMs: 12_501 + 10_001 },
    2,
    {
      worn: {
        weapon: `${'a'.repeat(64)}:7:rusty-sword`,
        'body-armour': `${'a'.repeat(64)}:4:leather-vest`,
      },
      skillID: 'heavy-swing',
    },
  ],

  // two hits of 31,000 a wolf, every 2,500 ms
  ['gear-taken-off', { xp: 45, playedMs: 15_001 }, 1, { worn: {}, skillID: 'heavy-swing' }],
])('it plays %s and keeps the choices for the next fight', (name, totals, starts, choices) => {
  const input = buildChains().find((chain) => chain.name === name);

  assert.ok(input);

  const last = runChain(rules, input).last;

  expect({ core: last.core, puts: new Set(last.puts) }).toStrictEqual({
    core: { shape: 7, ...totals, openStage: null, runBreak: null },
    puts: new Set([
      { key: { kind: 'build', id: 'build' }, value: { shape: 7, ...choices } },
      { key: { kind: 'node', id: '0_0' }, value: { shape: 7, starts, isCleared: true } },
    ]),
  });
});

test('it opens a fight with the lines of both items and names them for the report', () => {
  const input = buildChains().find((chain) => chain.name === 'gear');

  assert.ok(input);

  const last = runChain(rules, { ...input, drafts: input.drafts.slice(0, 3) }).last;
  const stage = rules.readCore(last.core).openStage;

  expect({ avatars: stage?.input.avatars, worn: stage?.worn }).toStrictEqual({
    avatars: [
      {
        build: {
          level: 1,
          lines: [
            { stat: 'fight/life', amount: 200_000 },
            { stat: 'fight/damage', amount: 2000 },
            { stat: 'fight/damage', amount: 739 },
            { stat: 'fight/life', amount: 5000 },
          ],
          skills: [{ id: 'weapon', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 }],
        },
        condition: { lifeMilli: 205_000 },
      },
    ],
    worn: [
      { itemID: `${'a'.repeat(64)}:7:rusty-sword`, class: 'sword' },
      { itemID: `${'a'.repeat(64)}:4:leather-vest`, class: 'body-armour' },
    ],
  });
});

test('it opens a fight with a helmet and two rings that only the content names', () => {
  const input = buildChains().find((chain) => chain.name === 'helmet-and-two-rings');

  assert.ok(input);

  const last = runChain(rules, { ...input, drafts: input.drafts.slice(0, 4) }).last;
  const stage = rules.readCore(last.core).openStage;

  expect({ lines: stage?.input.avatars[0]?.build.lines, worn: stage?.worn }).toStrictEqual({
    lines: [
      { stat: 'fight/life', amount: 200_000 },
      { stat: 'fight/damage', amount: 1000 },
      { stat: 'fight/life', amount: 3000 },
      { stat: 'fight/damage', amount: 500 },
      { stat: 'fight/damage', amount: 500 },
    ],
    worn: [
      { itemID: `${'a'.repeat(64)}:5:cap`, class: 'helmet' },
      { itemID: `${'a'.repeat(64)}:6:band`, class: 'ring' },
      { itemID: `${'a'.repeat(64)}:8:band`, class: 'ring' },
    ],
  });
});

test('it frees what a start names in a slot that the content took away or gave another class', () => {
  const input = buildChains().find((chain) => chain.name === 'freed-by-a-start');

  assert.ok(input);

  const last = runChain(rules, { ...input, drafts: input.drafts.slice(0, 1) }).last;
  const stage = rules.readCore(last.core).openStage;

  expect({
    lines: stage?.input.avatars[0]?.build.lines,
    worn: stage?.worn,
    builds: last.puts.filter((put) => JSON.stringify(put.key) === '{"kind":"build","id":"build"}'),
  }).toStrictEqual({
    lines: [
      { stat: 'fight/life', amount: 200_000 },
      { stat: 'fight/damage', amount: 1000 },
      { stat: 'fight/damage', amount: 500 },
    ],
    worn: [{ itemID: `${'a'.repeat(64)}:6:band`, class: 'ring' }],
    builds: [
      {
        key: { kind: 'build', id: 'build' },
        value: { shape: 7, worn: { 'ring-1': `${'a'.repeat(64)}:6:band` }, skillID: null },
      },
    ],
  });
});

test.each([
  ['freed-by-a-choice', 1, { weapon: `${'a'.repeat(64)}:7:rusty-sword` }],
  ['taken-out-of-a-lost-slot', 1, {}],
] as const)('it keeps no item in a lost slot after the choice of %s', (name, drafts, worn) => {
  const input = buildChains().find((chain) => chain.name === name);

  assert.ok(input);

  const last = runChain(rules, { ...input, drafts: input.drafts.slice(0, drafts) }).last;

  expect(last.puts).toStrictEqual([
    { key: { kind: 'build', id: 'build' }, value: { shape: 7, worn, skillID: null } },
  ]);
});

test.each([
  ['win', 2],
  ['defeat', 1],
  ['left-before-a-wave', 0],
  ['left-after-a-wave', 1],
  ['left-within-a-wave', 1],
  ['arrivals', 4],
  ['arrivals-left', 2],
  ['arrivals-defeat', 2],
] as const)('it pays the drops and the figures of each kill for %s', (name, kills) => {
  const input = buildChains().find((chain) => chain.name === name);

  if (!input) {
    throw new Error(name);
  }

  expect(runChain(rules, input).last.pay).toStrictEqual({
    drops: kills === 0 ? [] : [{ enemy: 'wolf', count: kills }],
    marks: [],
    figures: kills === 0 ? [] : [{ name: 'fight/kills', subject: 'wolf', amount: kills }],
  });
});

test('it pays five XP at the cap after a ten XP kill and defeat in the same wave', () => {
  const input = buildChains().find((chain) => chain.name === 'defeat-at-cap');

  if (!input) {
    throw new Error('Expected defeat fixture');
  }

  const last = runChain(rules, input).last;

  expect(last).toStrictEqual({
    core: { shape: 7, xp: 1_000_000_000_000, playedMs: 7001, openStage: null, runBreak: null },
    puts: [{ key: { kind: 'node', id: '0_0' }, value: { shape: 7, starts: 1, isCleared: false } }],
    pay: {
      drops: [{ enemy: 'wolf', count: 1 }],
      marks: [],
      figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
    },
  });
});

test('it checks the encounter against the opening entry size before making a stage', () => {
  const chain = buildChains().find((item) => item.name === 'starter');

  if (!chain) {
    throw new Error('Missing starter');
  }

  const schema = buildContentSchema(['bleeding/chance'], []);

  const parse = (size: number) =>
    schema.safeParse(withWaves(chain.content, { waveSizeMin: size, waveSizeMax: size }));

  const small = parse(3);

  if (!small.success) {
    throw small.error;
  }

  const replay = runReplay(rules, { ...chain, content: small.data });
  const encounter = rules.readCore(replay.opening.stated.core).openStage?.input.encounter;

  const wolf = {
    kind: 'wolf',
    level: 1,
    xp: 10,
    lines: [{ stat: 'fight/life' as const, amount: 30_000 }],
    skills: [{ id: 'weapon', attackMs: 1000, leastMilli: 10_000, mostMilli: 10_000 }],
  };

  expect(encounter).toStrictEqual({ kind: 'waves', groups: [[wolf, wolf, wolf]] });
  expect(parse(1000).success).toBe(false);
});

test('it opens a fight in ten items of twenty lines each, with every mark and the most enemies beside them', () => {
  const chain = buildChains().find((item) => item.name === 'win');

  assert.ok(chain);

  const schema = buildContentSchema(['bleeding/chance'], []);

  const slots = Array.from({ length: 10 }, (_, index) => ({
    id: `slot-${index}`,
    title: `Slot ${index}`,
    takes: ['charm'],
    emptyLines: [],
  }));

  const parse = (size: number) =>
    schema.safeParse({
      ...withWaves(chain.content, {
        waveCountMin: 1,
        waveCountMax: 1,
        waveSizeMin: size,
        waveSizeMax: size,
      }),
      items: { ...chain.content.items, bases: [], affixes: [] },
      drops: [],
      gear: { ...chain.content.gear, slots },
    });

  // the most enemies that the check lets through beside ten slots
  const sizes = Array.from({ length: 200 }, (_, index) => index + 1);
  const most = sizes.findLast((size) => parse(size).success);
  const parsed = parse(most ?? 0);

  assert.ok(parsed.success);

  const [start] = chain.drafts;
  const [node] = chain.facts;

  assert.ok(start && node && start.body !== null && typeof start.body === 'object');

  // an item has at most ten lines of its own and ten affixes
  const charms = slots.map((_, index) => ({
    kind: 'wear' as const,
    id: `${'a'.repeat(64)}:1000000:charm-of-the-old-woods-${index}`,
    class: 'charm',
    lines: Array.from({ length: 20 }, () => ({ stat: 'fight/damage' as const, amount: 1_000_000 })),
    rightID: `right${index}`,
  }));

  const marks = Array.from({ length: 20 }, (_, index) => ({
    name: `hunt-${100 + index}`,
    grantID: '0'.repeat(32),
  }));

  const worn = Object.fromEntries(charms.map((charm, index) => [`slot-${index}`, charm.id]));

  const body = Object.fromEntries([
    ...Object.entries(start.body),
    ...Object.entries({ marks, worn }),
  ]);

  const opened = runReplay(rules, {
    ...chain,
    content: parsed.data,
    facts: [node, ...charms],
    from: {
      ...chain.from,
      puts: [{ key: { kind: 'build', id: 'build' }, value: { shape: 7, worn, skillID: null } }],
    },
    drafts: [{ ...start, body }, ...chain.drafts.slice(1)],
  });

  expect(rules.readCore(opened.opening.stated.core).openStage?.worn).toStrictEqual(
    charms.map((charm) => ({ itemID: charm.id, class: 'charm' })),
  );
});
