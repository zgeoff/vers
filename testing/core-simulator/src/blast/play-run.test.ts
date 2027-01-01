import { expect, mock, test } from 'bun:test';
import type { Step } from '../steps/step-schema';
import { playRun } from './play-run';

function setupTest() {
  const stop = mock(() => Promise.resolve());
  const played: Array<string> = [];
  const duringPlay: Array<{ step: number; rules: Array<string> }> = [];
  const steps: Array<Step> = [{ kind: 'settle' }, { kind: 'lose-reply' }, { kind: 'delay-reply' }];

  return {
    stop,
    played,
    steps,
    world: {
      stop,
      duringPlay,
      run: (step: Step): Promise<unknown> => {
        played.push(step.kind);

        return Promise.resolve();
      },
      rest: (): Promise<Array<string>> => Promise.resolve([]),
      effects: () => ({ settle: 1 }),
    },
  };
}

test('it plays every step and reports what took effect', async () => {
  const ctx = setupTest();

  const run = await playRun(4, ctx.steps, () => Promise.resolve(ctx.world));

  expect(run).toStrictEqual({ seed: 4, effects: { settle: 1 }, failure: null });
  expect(ctx.played).toStrictEqual(['settle', 'lose-reply', 'delay-reply']);
  expect(ctx.stop).toHaveBeenCalledTimes(1);
});

test('it stops at the first rule that breaks during play, and keeps the steps up to it', async () => {
  const ctx = setupTest();

  const world = {
    ...ctx.world,
    run: async (step: Step) => {
      await ctx.world.run(step);

      const broken = ctx.played.filter((kind) => kind === 'lose-reply');

      ctx.world.duringPlay.push(
        ...broken.map(() => ({ step: 2, rules: ['goods-wrong', 'stuck'] })),
      );

      return { kind: 'paid' };
    },
  };

  const run = await playRun(4, ctx.steps, () => Promise.resolve(world));

  expect(run.failure).toStrictEqual({
    broke: 'goods-wrong',
    when: 'during-play',
    steps: ctx.steps.slice(0, 2),
    detail: '{"kind":"paid"}',
  });

  expect(ctx.played).toStrictEqual(['settle', 'lose-reply']);
});

test('it keeps every step for a rule that breaks only at rest', async () => {
  const ctx = setupTest();
  const world = { ...ctx.world, rest: () => Promise.resolve(['fight-half-paid']) };

  const run = await playRun(4, ctx.steps, () => Promise.resolve(world));

  expect(run.failure).toStrictEqual({
    broke: 'fight-half-paid',
    when: 'at-rest',
    steps: ctx.steps,
    detail: '',
  });
});

test('it reports a world that only fails to stop as a crash', async () => {
  const ctx = setupTest();
  const world = { ...ctx.world, stop: () => Promise.reject(new Error('it would not stop')) };

  const run = await playRun(4, ctx.steps, () => Promise.resolve(world));

  expect(run.failure).toStrictEqual({
    broke: 'crash',
    when: 'crash',
    steps: ctx.steps,
    detail: expect.stringContaining('it would not stop'),
  });
});

test('it reports a world that threw as a crash, and stops it', async () => {
  const ctx = setupTest();
  const world = { ...ctx.world, run: () => Promise.reject(new Error('the world broke')) };

  const run = await playRun(4, ctx.steps, () => Promise.resolve(world));

  expect(run.failure).toStrictEqual({
    broke: 'crash',
    when: 'crash',
    steps: ctx.steps.slice(0, 1),
    detail: expect.stringContaining('the world broke'),
  });

  expect(ctx.stop).toHaveBeenCalledTimes(1);
});
