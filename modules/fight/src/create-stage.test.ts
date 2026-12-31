import { expect, test } from 'bun:test';
import { hashStageState } from '@vers/chain';
import { buildFightRoll, createRNG } from '@vers/rolls';
import { buildExampleFight, createStage, defineEffect } from './index';

test('it hashes a step for an arrival and one for a win at the deadline', () => {
  const wolf = { kind: 'wolf', lines: [{ stat: 'fight/life', amount: -90_000 }] } as const;

  const input = buildExampleFight({
    name: 'deadline',
    avatar: [],
    encounter: { kind: 'waves', waves: [[wolf], [wolf]] },
  }).input;

  const stage = createStage([], { ...input, maximumMs: 2001 });
  const state = { life: [100_000], rng: '0'.repeat(32), groups: 2 };

  const first = {
    ...state,
    atMs: 1001,
    drops: [{ enemy: 'wolf', count: 1 }],
    end: 'running',
    xp: 1,
  } as const;

  const last = {
    ...state,
    atMs: 2001,
    drops: [{ enemy: 'wolf', count: 2 }],
    end: 'won',
    xp: 2,
  } as const;

  expect(stage.advance(2001)).toStrictEqual([
    { atMs: 1001, result: hashStageState(first) },
    { atMs: 2001, result: hashStageState(last) },
  ]);
});

test('it starts two independent roll streams at the documented state and resumes either', () => {
  const state = buildFightRoll('6a4f12f57f350326fb569913988c2cfe', {
    sourceID: 'group-0-enemy-0',
    skillID: 'weapon',
    effectID: 'bleeding',
    targetID: 'avatar-0',
    rollName: 'open',
  });

  const first = createRNG(state);
  const second = createRNG(state);
  const draw = first.getInt(0, 999_999);
  const resumed = createRNG(first.getState());

  expect([
    state,
    draw,
    first.getInt(0, 999_999),
    resumed.getInt(0, 999_999),
    second.getInt(0, 999_999),
  ]).toStrictEqual(['9999348599abc9b2ef958abe0d5e8597', 987_081, 689_603, 689_603, 987_081]);
});

test('it hashes the state after the avatar draws from its named arrival roll', () => {
  const input = buildExampleFight({
    name: 'one draw',
    avatar: [],
    encounter: {
      kind: 'waves',
      waves: [[{ kind: 'wolf', lines: [{ stat: 'fight/life', amount: -90_000 }] }]],
    },
  }).input;

  const effect = defineEffect<'fight', number>({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'enemies-arrived' && view.self === 'avatar-0'
        ? { state: state + view.roll('open') }
        : null,
  });

  const stage = createStage([effect], { ...input, maximumMs: 1000 });

  const random = createRNG(
    buildFightRoll(input.seed, {
      sourceID: 'avatar-0',
      skillID: 'none',
      effectID: 'fight',
      targetID: 'avatar-0',
      rollName: 'open',
    }),
  );

  random.getInt(0, 999_999);

  const result = hashStageState({
    atMs: 1000,
    drops: [{ enemy: 'wolf', count: 1 }],
    end: 'won',
    groups: 1,
    life: [100_000],
    rng: random.getState(),
    xp: 1,
  });

  expect(stage.advance(1000)).toStrictEqual([{ atMs: 1000, result }]);
});
