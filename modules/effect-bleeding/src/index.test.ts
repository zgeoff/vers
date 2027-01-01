import { expect, test } from 'bun:test';
import { buildExampleFight, createStage, defineEffect } from '@vers/fight';
import type { FightMoment } from '@vers/fight';
import invariant from 'tiny-invariant';
import { examples } from './examples';
import { createBleeding } from './index';

test('it wins after eight seconds instead of nine and keeps the same steps in millisecond cuts', () => {
  const [example] = examples();

  invariant(example);

  const input = example.input;
  const plain = createStage([], input);

  plain.advance(input.maximumMs);

  const stage = createStage([createBleeding()], input);
  const steps = stage.advance(input.maximumMs);
  const moments: Array<FightMoment> = [];

  const cut = createStage([createBleeding()], input, {
    onMoment: (moment) => {
      moments.push(moment);
    },
  });

  const sliced = Array.from({ length: 10_002 }, (_, atMs) => cut.advance(atMs)).flat();

  const lost = moments
    .filter((moment) => moment.kind === 'hit-finished')
    .filter((moment) => moment.hit.to === 'avatar-0')
    .reduce((total, moment) => total + moment.lost.lostMilli, 0);

  expect({
    without: plain.readOutcome().atMs,
    atMs: stage.readOutcome().atMs,
    steps: sliced,
    hits: moments.filter((moment) => moment.kind === 'hit-finished').length,
    ticks: moments.filter((moment) => moment.kind === 'hurt').length,
    snapshot: cut.readSnapshot(),
    outcome: cut.readOutcome(),
    life: stage.readSnapshot().fighters[0]?.lifeMilli,
  }).toStrictEqual({
    without: 9001,
    atMs: 8001,
    steps: [...steps],
    hits: 15,
    ticks: 13,
    snapshot: stage.readSnapshot(),
    outcome: stage.readOutcome(),
    life: 100_000 - lost,
  });
});

test('it keeps the first tick due through ten hits a second', () => {
  const [example] = examples();

  invariant(example);

  const [avatar] = example.input.avatars;

  invariant(avatar);

  const moments: Array<FightMoment> = [];

  const stage = createStage(
    [createBleeding()],
    {
      ...example.input,
      avatars: [
        {
          ...avatar,
          build: {
            ...avatar.build,
            skills: [{ id: 'fast', attackMs: 100, leastMilli: 0, mostMilli: 0 }],
          },
        },
      ],
    },
    {
      onMoment: (moment) => {
        moments.push(moment);
      },
    },
  );

  stage.advance(1601);

  expect(
    moments.filter((moment) => moment.kind === 'hurt').map((moment) => moment.atUs),
  ).toStrictEqual([600_001, 1_100_001, 1_600_001]);
});

test('it uses the three named rolls from the formats example and isolates unrelated draws', () => {
  const rolls: Array<{ other: number; open: number }> = [];

  const effect = defineEffect({
    id: 'bleeding',
    stats: ['bleeding/chance'],
    start: 0,
    react: (_, event, view) => {
      if (
        event.kind === 'hit-finished' &&
        event.hit.to === view.self &&
        view.self === 'group-0-enemy-0'
      ) {
        rolls.push({ other: view.roll('other'), open: view.roll('open') });
      }

      return null;
    },
  });

  const input = buildExampleFight({
    name: 'vector',
    avatar: [{ stat: 'bleeding/chance', amount: 1 }],
    encounter: { kind: 'waves', groups: [[{ kind: 'wolf', lines: [] }]] },
  }).input;

  const stage = createStage([effect], { ...input, seed: '6a4f12f57f350326fb569913988c2cfe' });

  stage.advance(3001);

  expect(rolls).toStrictEqual([
    { other: 411_826, open: 987_081 },
    { other: 853_748, open: 689_603 },
    { other: 546_407, open: 204_823 },
  ]);
});

test('it keeps an open wound and its source through a wave change for exactly eight ticks', () => {
  const input = buildExampleFight({
    name: 'carry',
    avatar: [],
    encounter: {
      kind: 'waves',
      groups: [
        [
          {
            kind: 'wolf',
            lines: [
              { stat: 'fight/life', amount: -80_000 },
              { stat: 'bleeding/chance', amount: 1_000_000 },
              { stat: 'bleeding/damage', amount: 1000 },
            ],
          },
        ],
        [{ kind: 'wolf', lines: [] }],
      ],
    },
  }).input;

  const moments: Array<FightMoment> = [];

  const stage = createStage([createBleeding()], input, {
    onMoment: (moment) => {
      moments.push(moment);
    },
  });

  stage.advance(2001);

  const wound = stage.readSnapshot().fighters[0]?.effects;

  stage.advance(5500);

  const hurts = moments.filter((moment) => moment.kind === 'hurt');

  expect({
    wound,
    times: hurts.map((moment) => moment.atUs),
    sources: [...new Set(hurts.map((moment) => moment.by))],
    effects: stage.readSnapshot().fighters[0]?.effects,
  }).toStrictEqual({
    wound: [{ id: 'bleeding', wakesAtMs: 2501 }],
    times: [1_500_001, 2_000_001, 2_500_001, 3_000_001, 3_500_001, 4_000_001, 4_500_001, 5_000_001],
    sources: ['group-0-enemy-0'],
    effects: [{ id: 'bleeding', wakesAtMs: null }],
  });
});

test('it resolves two active effects by ID and applies every answer in order', () => {
  const input = buildExampleFight({
    name: 'order',
    avatar: [{ stat: 'bleeding/chance', amount: 1 }],
    encounter: { kind: 'waves', groups: [[{ kind: 'wolf', lines: [] }]] },
  }).input;

  const first = defineEffect({
    id: 'bleeding',
    stats: ['bleeding/chance'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'enemies-arrived'
        ? { state, moves: [{ kind: 'hurt', by: view.self, to: 'group-0-enemy-0', amountMilli: 1 }] }
        : null,
  });

  const last = defineEffect({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'enemies-arrived'
        ? { state, moves: [{ kind: 'hurt', by: view.self, to: 'group-0-enemy-0', amountMilli: 2 }] }
        : null,
  });

  const moments: Array<FightMoment> = [];

  const stage = createStage([last, first], input, {
    onMoment: (moment) => {
      moments.push(moment);
    },
  });

  stage.advance(1);

  expect(
    moments
      .filter((moment) => moment.kind === 'hurt')
      .map((moment) => [moment.by, moment.effect, moment.lost.leftMilli]),
  ).toStrictEqual([
    ['avatar-0', 'bleeding', 99_999],
    ['avatar-0', 'fight', 99_997],
    ['group-0-enemy-0', 'bleeding', 99_996],
    ['group-0-enemy-0', 'fight', 99_994],
  ]);
});

test('it constructs independent effects, examples and interleaved stages', () => {
  const effect = createBleeding();
  const [first] = examples();
  const [second] = examples();

  invariant(first && second);

  const wounded = createStage([effect], first.input);

  wounded.advance(1001);

  const fresh = createStage([effect], second.input);

  fresh.advance(1);

  expect({
    sameEffect: effect === createBleeding(),
    sameBuild: first.input.avatars[0]?.build === second.input.avatars[0]?.build,
    sameEncounter: first.input.encounter === second.input.encounter,
    wounded: wounded.readSnapshot().fighters[1]?.effects,
    fresh: fresh.readSnapshot().fighters[1]?.effects,
  }).toStrictEqual({
    sameEffect: false,
    sameBuild: false,
    sameEncounter: false,
    wounded: [{ id: 'bleeding', wakesAtMs: 1501 }],
    fresh: [],
  });
});
