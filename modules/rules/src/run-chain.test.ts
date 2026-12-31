import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { buildContentSchema } from './avatar/content/build-content-schema';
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

  expect(last.core).toStrictEqual({ shape: 3, xp, playedMs, openStage: null });

  expect(last.puts).toStrictEqual([
    { key: { kind: 'node', id: '0_0' }, value: { shape: 3, starts: 1, isCleared } },
  ]);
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
      weapon: `${'a'.repeat(64)}:7:rusty-sword`,
      'body-armour': `${'a'.repeat(64)}:4:leather-vest`,
      skillID: null,
    },
  ],

  // three hits of 15,000 a wolf to the end of the first fight, then one of 32,739 every 2,500 ms
  [
    'gear-during-a-fight',
    { xp: 90, playedMs: 12_501 + 10_001 },
    2,
    {
      weapon: `${'a'.repeat(64)}:7:rusty-sword`,
      'body-armour': `${'a'.repeat(64)}:4:leather-vest`,
      skillID: 'heavy-swing',
    },
  ],

  // two hits of 31,000 a wolf, every 2,500 ms
  [
    'gear-taken-off',
    { xp: 45, playedMs: 15_001 },
    1,
    { weapon: null, 'body-armour': null, skillID: 'heavy-swing' },
  ],
])('it plays %s and keeps the choices for the next fight', (name, totals, starts, choices) => {
  const input = buildChains().find((chain) => chain.name === name);

  assert.ok(input);

  const last = runChain(rules, input).last;

  expect({ core: last.core, puts: new Set(last.puts) }).toStrictEqual({
    core: { shape: 3, ...totals, openStage: null },
    puts: new Set([
      { key: { kind: 'build', id: 'build' }, value: { shape: 3, ...choices } },
      { key: { kind: 'node', id: '0_0' }, value: { shape: 3, starts, isCleared: true } },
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
          skills: [{ id: 'weapon', damageMilli: 14_000, attackMs: 1250 }],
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
    core: { shape: 3, xp: 1_000_000_000_000, playedMs: 7001, openStage: null },
    puts: [{ key: { kind: 'node', id: '0_0' }, value: { shape: 3, starts: 1, isCleared: false } }],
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

  const encounter = chain.content.encounter;
  const schema = buildContentSchema(['bleeding/chance'], []);

  const parse = (size: number) =>
    schema.safeParse({
      ...chain.content,
      encounter: {
        ...encounter,
        tuning: { ...encounter.tuning, waveSizeMin: size, waveSizeMax: size },
      },
    });

  const small = parse(3);

  if (!small.success) {
    throw small.error;
  }

  const replay = runReplay(rules, { ...chain, content: small.data });

  expect(rules.readCore(replay.opening.stated.core).openStage?.input.encounter).toMatchObject({
    kind: 'waves',
    waves: [[{ kind: 'wolf' }, { kind: 'wolf' }, { kind: 'wolf' }]],
  });

  expect(parse(1000).success).toBe(false);
});
