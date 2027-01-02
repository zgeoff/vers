import { expect, mock, test } from 'bun:test';
import { runBlast } from './run-blast';
import type { BlastFailure, BlastRun } from './types';

function setupTest() {
  const seeds: Array<number> = [];
  const stop = mock(() => {});

  return {
    seeds,
    stop,
    player: (run: (seed: number) => Partial<BlastRun>) => ({
      stop,
      play(seed: number): Promise<BlastRun> {
        seeds.push(seed);

        return Promise.resolve({ seed, effects: {}, failure: null, ...run(seed) });
      },
    }),
  };
}

test('it plays the seeds one after another from the first, on every player', async () => {
  const ctx = setupTest();

  const result = await runBlast(
    { seed: 40, limit: { runs: 5 } },
    {
      players: [ctx.player(() => ({})), ctx.player(() => ({}))],
      kinds: [],
      pickWorld: (seed) => (seed === 42 ? 'offline' : 'online'),
      now: () => 0,
      writeFailure: () => Promise.resolve(),
      writeTest: () => Promise.resolve(null),
    },
  );

  expect(ctx.seeds).toStrictEqual([40, 41, 42, 43, 44]);

  expect(result).toStrictEqual({
    runs: 5,
    failed: 0,
    never: [],
    saved: [],
    seed: 40,
    online: 4,
    offline: 1,
  });

  expect(ctx.stop).toHaveBeenCalledTimes(2);
});

test('it starts no run after its minutes are over', async () => {
  const ctx = setupTest();
  let nowMs = 0;

  const player = ctx.player(() => {
    nowMs += 25_000;

    return {};
  });

  const result = await runBlast(
    { seed: 1, limit: { minutes: 1 } },
    {
      players: [player],
      kinds: [],
      pickWorld: (seed) => (seed === 42 ? 'offline' : 'online'),
      now: () => nowMs,
      writeFailure: () => Promise.resolve(),
      writeTest: () => Promise.resolve(null),
    },
  );

  expect(result.runs).toBe(3);
});

test('it names each kind of step that never took effect, and does not count that as a failure', async () => {
  const ctx = setupTest();

  const result = await runBlast(
    { seed: 1, limit: { runs: 2 } },
    {
      players: [ctx.player((seed) => ({ effects: { settle: seed === 2 ? 1 : 0, wear: 0 } }))],
      kinds: ['settle', 'wear', 'kill-tab'],
      pickWorld: (seed) => (seed === 42 ? 'offline' : 'online'),
      now: () => 0,
      writeFailure: () => Promise.resolve(),
      writeTest: () => Promise.resolve(null),
    },
  );

  expect(result).toMatchObject({ failed: 0, never: ['wear', 'kill-tab'] });
});

test('it keeps each failure before it replays any, and counts one that will not repeat', async () => {
  const ctx = setupTest();
  const events: Array<string> = [];

  const broken: BlastFailure = {
    broke: 'fight-paid-twice',
    when: 'at-rest',
    steps: [{ kind: 'settle' }],
    detail: '',
  };

  const result = await runBlast(
    { seed: 1, limit: { runs: 3 } },
    {
      players: [ctx.player((seed) => ({ failure: seed === 2 ? null : broken }))],
      kinds: [],
      pickWorld: (seed) => (seed === 42 ? 'offline' : 'online'),
      now: () => 0,
      writeFailure: (seed) => {
        events.push(`keep ${seed}`);

        return Promise.resolve();
      },
      writeTest: (seed) => {
        events.push(`replay ${seed}`);

        const file = seed === 1 ? 'saved/ordinary/blast-1.json' : null;

        return Promise.resolve(file);
      },
    },
  );

  expect(events).toStrictEqual(['keep 1', 'keep 3', 'replay 1', 'replay 3']);
  expect(result).toMatchObject({ failed: 2, saved: ['saved/ordinary/blast-1.json'] });
});

test('it saves three failures that repeat, past the ones that do not', async () => {
  const ctx = setupTest();

  const broken: BlastFailure = {
    broke: 'crash',
    when: 'crash',
    steps: [{ kind: 'settle' }],
    detail: 'it broke',
  };

  const result = await runBlast(
    { seed: 1, limit: { runs: 9 } },
    {
      players: [ctx.player(() => ({ failure: broken }))],
      kinds: [],
      pickWorld: (seed) => (seed === 42 ? 'offline' : 'online'),
      now: () => 0,
      writeFailure: () => Promise.resolve(),
      writeTest: (seed) => {
        const file = seed < 4 ? null : `blast-${seed}.json`;

        return Promise.resolve(file);
      },
    },
  );

  expect(result).toMatchObject({
    failed: 9,
    saved: ['blast-4.json', 'blast-5.json', 'blast-6.json'],
  });
});

test('it stops its players when one of them throws', async () => {
  const ctx = setupTest();

  const blast = runBlast(
    { seed: 1, limit: { runs: 1 } },
    {
      players: [{ stop: ctx.stop, play: () => Promise.reject(new Error('no process')) }],
      kinds: [],
      pickWorld: (seed) => (seed === 42 ? 'offline' : 'online'),
      now: () => 0,
      writeFailure: () => Promise.resolve(),
      writeTest: () => Promise.resolve(null),
    },
  );

  await expect(blast).rejects.toThrow('no process');

  expect(ctx.stop).toHaveBeenCalledTimes(1);
});
