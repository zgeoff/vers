import { expect, test } from 'bun:test';
import { startSettler } from './start-settler';

test('it starts automatically, bounds passes and preserves a wake during an empty pass', async () => {
  const calls: Array<string> = [];
  const first = Promise.withResolvers<'idle'>();
  const second = Promise.withResolvers<'idle'>();
  const resumed = Promise.withResolvers<void>();
  const tasks: Array<Promise<void>> = [];

  const settler = startSettler({
    now: () => 0,
    runBackground: (_, work) => {
      tasks.push(work());
    },
    fightsAtOnce: 2,
    readPending: () => ['a', 'b', 'c'],
    runPass: (id) => {
      calls.push(id);

      if (calls.length === 1) {
        return first.promise;
      }

      if (id === 'b') {
        return second.promise;
      }

      if (id === 'a') {
        resumed.resolve();
      }

      return Promise.resolve('idle' as const);
    },
    schedule: () => {
      throw new Error('unexpected retry');
    },
    reportFault: () => {},
  });

  expect(calls).toStrictEqual(['a', 'b']);

  settler.wake('a');
  settler.wake('a');

  expect(calls).toStrictEqual(['a', 'b']);

  first.resolve('idle');

  await resumed.promise;

  expect(calls).toStrictEqual(['a', 'b', 'c', 'a']);

  settler.stop();
  second.resolve('idle');

  await Promise.all(tasks);
});

test('it releases capacity during retries and ignores delivery wakes during backoff', async () => {
  const calls: Array<string> = [];
  const waits: Array<number> = [];
  const results = ['busy', 'unknown', 'unknown', 'stopped', 'stopped', 'settled', 'idle'] as const;
  let index = 0;
  const done = Promise.withResolvers<void>();
  const tasks: Array<Promise<void>> = [];

  const settler = startSettler({
    now: () => 0,
    runBackground: (_, work) => {
      tasks.push(work());
    },
    fightsAtOnce: 1,
    readPending: () => ['a', 'b'],
    runPass: (id) => {
      if (id === 'b') {
        calls.push(id);

        return Promise.resolve('idle' as const);
      }

      calls.push(id);

      const result = results[index++];

      if (result === 'idle') {
        done.resolve();
      }

      return Promise.resolve(result ?? 'idle');
    },
    schedule: (delayMs, resume) => {
      waits.push(delayMs);

      queueMicrotask(() => {
        settler.wake('a');

        resume();
      });

      return () => {};
    },
    reportFault: () => {},
  });

  await done.promise;

  settler.stop();

  await Promise.all(tasks);

  expect(calls).toStrictEqual(['a', 'b', 'a', 'a', 'a', 'a', 'a', 'a']);
  expect(waits).toStrictEqual([1000, 10_000, 20_000, 60_000, 120_000]);
});

test('it retries a transaction fault as stopped and cancels the timer on shutdown', async () => {
  const tasks: Array<Promise<void>> = [];
  const events: Array<unknown> = [];

  const error = new Error('refused');

  const settler = startSettler({
    now: () => 0,
    fightsAtOnce: 1,
    readPending: () => ['a'],
    runBackground: (_, work) => {
      tasks.push(work());
    },
    runPass: () => Promise.reject(error),
    reportFault: (id, fault) => {
      events.push(id, fault);
    },
    schedule: (delayMs) => {
      events.push(delayMs);

      return () => {
        events.push('cancelled');
      };
    },
  });

  await Promise.all(tasks);

  settler.wake('a');
  settler.stop();

  expect(events).toStrictEqual(['a', error, 60_000, 'cancelled']);
});

test.each([
  { reason: 'unknown', firstMs: 10_000, limitMs: 300_000 },
  { reason: 'stopped', firstMs: 60_000, limitMs: 3_600_000 },
] as const)('it caps $reason retries and resets after progress', async (row) => {
  const tasks: Array<Promise<void>> = [];
  const waits: Array<number> = [];
  const done = Promise.withResolvers<void>();
  let attempts = 0;

  const settler = startSettler({
    now: () => 0,
    fightsAtOnce: 1,
    readPending: () => ['a'],
    runBackground: (_, work) => {
      tasks.push(work());
    },
    runPass: () => {
      attempts += 1;

      if (attempts === 11) {
        return Promise.resolve('settled' as const);
      }

      if (attempts === 13) {
        done.resolve();

        return Promise.resolve('idle' as const);
      }

      return Promise.resolve(row.reason);
    },
    schedule: (delayMs, resume) => {
      waits.push(delayMs);

      queueMicrotask(resume);

      return () => {};
    },
    reportFault: () => {},
  });

  await done.promise;

  settler.stop();

  await Promise.all(tasks);

  expect(waits.slice(-3)).toStrictEqual([row.limitMs, row.limitMs, row.firstMs]);
});

test.each([
  {
    name: 'five in a row once, with a busy answer between them',
    passes: ['unknown', 'stopped', 'busy', 'unknown', 'unknown', 'stopped', 'unknown'],
    faults: ['Avatar a has failed to settle 5 times in a row at 1970-01-01T00:00:00.000Z: stopped'],
  },
  {
    name: 'a fault that stays, once at first and once at the fifth',
    passes: ['fault', 'fault', 'fault', 'fault', 'fault', 'fault'],
    faults: [
      'the save broke',
      'Avatar a has failed to settle 5 times in a row at 1970-01-01T00:00:00.000Z: stopped',
    ],
  },
  {
    name: 'a fault that comes after a lost answer',
    passes: ['unknown', 'fault', 'fault'],
    faults: ['the save broke'],
  },
  {
    name: 'nothing for four, a success and four more',
    passes: [
      'unknown',
      'unknown',
      'unknown',
      'unknown',
      'settled',
      'unknown',
      'unknown',
      'unknown',
      'unknown',
    ],
    faults: [],
  },
] as const)('it reports $name', async (row) => {
  const tasks: Array<Promise<void>> = [];
  const faults: Array<unknown> = [];
  const passes = [...row.passes];
  const done = Promise.withResolvers<void>();

  const settler = startSettler({
    now: () => 0,
    fightsAtOnce: 1,
    readPending: () => ['a'],
    runBackground: (_, work) => {
      tasks.push(work());
    },
    runPass: () => {
      const pass = passes.shift();

      if (!pass) {
        done.resolve();
      }

      if (pass === 'fault') {
        return Promise.reject(new Error('the save broke'));
      }

      return Promise.resolve(pass ?? 'idle');
    },
    schedule: (_, resume) => {
      queueMicrotask(resume);

      return () => {};
    },
    reportFault: (id, fault) => {
      faults.push([id, fault]);
    },
  });

  await done.promise;

  settler.stop();

  await Promise.all(tasks);

  expect(faults).toStrictEqual(row.faults.map((message) => ['a', new Error(message)]));
});
