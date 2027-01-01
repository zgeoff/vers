import { expect, test } from 'bun:test';
import { writeSteps } from './write-steps';

function setupTest() {
  const run = { kind: 'online', seed: 11, steps: ['open-tab', 'lose-reply', 'close-tab'] } as const;
  const files: Array<unknown> = [];

  const write = (file: unknown, slow: boolean) => {
    files.push({ file, slow });

    return Promise.resolve('lost.json');
  };

  return { run, files, write };
}

test('it removes irrelevant steps while preserving the first broken rule at rest', async () => {
  const ctx = setupTest();

  const result = await writeSteps(
    ctx.run,
    (steps: ReadonlyArray<string>) =>
      Promise.resolve({
        rules: steps.includes('lose-reply') ? ['loss-untold', 'stuck'] : ['stuck'],
        elapsedMs: 3001,
      }),
    ctx.write,
  );

  expect(result).toStrictEqual({ broke: 'loss-untold', file: 'lost.json', steps: 1 });

  expect(ctx.files).toStrictEqual([
    { file: { kind: 'online', seed: 11, steps: ['lose-reply'], broke: 'loss-untold' }, slow: true },
  ]);
});

test('it keeps a rule that breaks only during play when asked to look there', async () => {
  const ctx = setupTest();

  const result = await writeSteps(
    ctx.run,
    (steps: ReadonlyArray<string>) =>
      Promise.resolve({
        rules: [],
        duringPlay: steps.includes('open-tab') ? [{ rules: ['goods-wrong'] }] : undefined,
        elapsedMs: 1,
      }),
    ctx.write,
    { when: 'during-play' },
  );

  expect(result).toStrictEqual({ broke: 'goods-wrong', file: 'lost.json', steps: 1 });

  expect(ctx.files).toStrictEqual([
    { file: { kind: 'online', seed: 11, steps: ['open-tab'], broke: 'goods-wrong' }, slow: false },
  ]);
});

test('it keeps a step without which another rule would break first', async () => {
  const ctx = setupTest();

  const result = await writeSteps(
    ctx.run,
    (steps: ReadonlyArray<string>) => {
      const early = steps.includes('close-tab') ? [] : [{ rules: ['fight-half-paid'] }];

      return Promise.resolve({
        rules: [],
        duringPlay: [...early, { rules: ['goods-wrong'] }],
        elapsedMs: 1,
      });
    },
    ctx.write,
    { when: 'during-play', broke: 'goods-wrong' },
  );

  expect(result).toStrictEqual({ broke: 'goods-wrong', file: 'lost.json', steps: 1 });

  expect(ctx.files).toStrictEqual([
    { file: { kind: 'online', seed: 11, steps: ['close-tab'], broke: 'goods-wrong' }, slow: false },
  ]);
});

test('it writes nothing when the replay breaks another rule than the run did', async () => {
  const ctx = setupTest();

  const result = await writeSteps(
    ctx.run,
    () => Promise.resolve({ rules: ['fight-half-paid'], elapsedMs: 1 }),
    ctx.write,
    { broke: 'goods-wrong' },
  );

  expect(result).toStrictEqual({ broke: null });
  expect(ctx.files).toStrictEqual([]);
});

test('it saves the steps as they are once its time is over', async () => {
  const ctx = setupTest();

  const result = await writeSteps(
    ctx.run,
    () => Promise.resolve({ rules: ['stuck'], elapsedMs: 1 }),
    ctx.write,
    { hasTime: () => false },
  );

  expect(result).toStrictEqual({ broke: 'stuck', file: 'lost.json', steps: 3 });
});

test('it writes nothing after recovery hides the failure', async () => {
  const ctx = setupTest();

  const result = await writeSteps(
    ctx.run,
    () => Promise.resolve({ rules: [], elapsedMs: 1 }),
    ctx.write,
  );

  expect(result).toStrictEqual({ broke: null });
  expect(ctx.files).toStrictEqual([]);
});

test('it reports a failure that disappears on repeat', async () => {
  const ctx = setupTest();
  let attempts = 0;
  const replay = () => Promise.resolve({ rules: attempts++ === 0 ? ['stuck'] : [], elapsedMs: 1 });

  await expect(writeSteps(ctx.run, replay, ctx.write)).rejects.toThrow('did not repeat');

  expect(ctx.files).toStrictEqual([]);
});
