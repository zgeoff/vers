import { expect, test } from 'bun:test';
import { hashStageState } from '@vers/chain';
import { buildFightRoll, createRNG } from '@vers/rolls';
import { buildExampleFight, createStage, defineEffect } from './index';

test('it hashes both steps of a win at the deadline in canonical field order', () => {
  const input = buildExampleFight({
    name: 'deadline',
    avatar: [],
    waves: [[{ kind: 'wolf', lines: [{ stat: 'fight/life', amount: -90_000 }] }]],
  }).input;

  const stage = createStage([], { ...input, maximumMs: 1000 });

  expect(stage.advance(1000)).toStrictEqual([
    { atMs: 1000, result: 'ae7b047d813ff724e6c74e4496f7fb43fecea1beec7075e6e046a546d8be919d' },
    { atMs: 1000, result: '695b271996d51146b4f5f9d135250aa49f19e9e8dda411c3da171d7ee343163e' },
  ]);
});

test('it starts two independent roll streams at the documented state and resumes either', () => {
  const state = buildFightRoll('6a4f12f57f350326fb569913988c2cfe', {
    sourceID: 'wave-0-enemy-0',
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
  ]).toStrictEqual(['b3a22c56a17a3fbf624300da12d996d4', 909_651, 915_869, 915_869, 909_651]);
});

test('it hashes the state after the avatar draws from its named wave roll', () => {
  const input = buildExampleFight({
    name: 'one draw',
    avatar: [],
    waves: [[{ kind: 'wolf', lines: [{ stat: 'fight/life', amount: -90_000 }] }]],
  }).input;

  const effect = defineEffect<'fight', number>({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'wave-started' && view.self === 'avatar-0'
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

  const state = {
    atMs: 1000,
    drops: [{ enemy: 'wolf', count: 1 }],
    life: [100_000],
    rng: random.getState(),
    waves: 1,
    xp: 1,
  };

  expect(stage.advance(1000)).toStrictEqual([
    { atMs: 1000, result: hashStageState({ ...state, end: 'running' }) },
    { atMs: 1000, result: hashStageState({ ...state, end: 'won' }) },
  ]);
});

test('it isolates each reading of the last cleared wave', () => {
  const stage = createStage(
    [],
    buildExampleFight({
      name: 'one wave',
      avatar: [],
      waves: [[{ kind: 'wolf', lines: [{ stat: 'fight/life', amount: -90_000 }] }]],
    }).input,
  );

  stage.advance(1001);

  const first = stage.readOutcome().atLastWave;
  const second = stage.readOutcome().atLastWave;

  expect(second).toStrictEqual({
    xp: 1,
    drops: [{ enemy: 'wolf', count: 1 }],
    figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
  });

  expect(second.drops[0]).not.toBe(first.drops[0]);
  expect(second.figures[0]).not.toBe(first.figures[0]);
});
