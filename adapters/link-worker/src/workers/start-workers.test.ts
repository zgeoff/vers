import { expect, jest, onTestFinished, test } from 'bun:test';
import { startWorkers } from './start-workers';
import type { WorkerStates } from './types';

function setupTest() {
  const log: Array<string> = [];
  const seen: Array<WorkerStates> = [];
  const pagePorts = { game: new Array<MessagePort>(), features: new Array<MessagePort>() };
  const errors = { game: new Array<EventTarget>(), features: new Array<EventTarget>() };

  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();

    for (const port of [...pagePorts.game, ...pagePorts.features]) {
      port.close();
    }
  });

  return {
    log,
    seen,
    fail: (service: 'game' | 'features', message: string, worker = -1) =>
      errors[service].at(worker)?.dispatchEvent(new ErrorEvent('error', { message })),
    answer: async (service: 'game' | 'features') => {
      pagePorts[service].at(-1)?.postMessage({ service, release: 'build-1', startedAtMs: 1 });

      const turn = new MessageChannel();

      const passed = Promise.withResolvers<unknown>();

      turn.port1.addEventListener('message', passed.resolve, { once: true });
      turn.port1.start();
      turn.port2.postMessage('turn');

      await passed.promise;

      turn.port1.close();
    },
    openWorker: (service: 'game' | 'features') => {
      const target = new EventTarget();

      log.push(`open ${service}`);
      errors[service].push(target);

      return {
        addEventListener: (type: string, listener: (event: Event) => void) => {
          target.addEventListener(type, listener);
        },
        postMessage: (_message: unknown, ports: ReadonlyArray<MessagePort>) => {
          const [pagePort] = ports;

          if (pagePort) {
            pagePorts[service].push(pagePort);
          }
        },
        terminate: () => {
          log.push(`end ${service}`);
        },
      };
    },
    recordStates: (states: WorkerStates) => {
      seen.push(states);
    },
  };
}

test('it reports both workers ready after a normal start', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  await ctx.answer('game');
  await ctx.answer('features');

  await ready;

  expect({ log: ctx.log, seen: ctx.seen }).toStrictEqual({
    log: ['open game', 'open features'],
    seen: [
      { game: { kind: 'ready', why: null }, features: { kind: 'starting', why: null } },
      { game: { kind: 'ready', why: null }, features: { kind: 'ready', why: null } },
    ],
  });
});

test('it reports nothing new while healthy workers keep answering', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  await ctx.answer('game');
  await ctx.answer('features');

  await ready;

  const before = ctx.seen.length;

  jest.advanceTimersByTime(10_000);

  await ctx.answer('features');
  await ctx.answer('game');

  jest.advanceTimersByTime(9999);

  expect({ log: ctx.log, changes: ctx.seen.length - before }).toStrictEqual({
    log: ['open game', 'open features'],
    changes: 0,
  });
});

test('it fails with the reason when the game worker fails to start', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  ctx.fail('game', 'newer');

  const [outcome] = await Promise.allSettled([ready]);

  expect(outcome).toMatchObject({
    status: 'rejected',
    reason: { message: 'The game could not start', cause: 'newer' },
  });

  expect(ctx.seen.at(-1)?.game).toStrictEqual({ kind: 'failed', why: 'newer' });
  expect(jest.getTimerCount()).toBe(0);
});

test('it is ready with the game alone when the features worker fails to start', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  ctx.fail('features', 'newer');

  await ctx.answer('game');

  await ready;

  expect(ctx.seen.at(-1)).toStrictEqual({
    game: { kind: 'ready', why: null },
    features: { kind: 'failed', why: 'newer' },
  });
});

test('it is ready with the game alone when the browser refuses the features worker, and tries again', async () => {
  const ctx = setupTest();
  const refusals = ['blocked'];

  const ready = startWorkers((service) => {
    const refusal = service === 'features' ? refusals.pop() : undefined;

    if (refusal !== undefined) {
      throw new Error(refusal);
    }

    return ctx.openWorker(service);
  }, ctx.recordStates);

  await ctx.answer('game');

  await ready;

  jest.advanceTimersByTime(10_000);

  await ctx.answer('game');
  await ctx.answer('features');

  expect({ log: ctx.log, seen: ctx.seen }).toStrictEqual({
    log: ['open game', 'open features'],
    seen: [
      {
        game: { kind: 'starting', why: null },
        features: { kind: 'failed', why: 'blocked' },
      },
      { game: { kind: 'ready', why: null }, features: { kind: 'failed', why: 'blocked' } },
      { game: { kind: 'ready', why: null }, features: { kind: 'ready', why: null } },
    ],
  });
});

test('it reports no reason when a worker script fails to load', async () => {
  const ctx = setupTest();

  const ready = startWorkers((service) => {
    const worker = ctx.openWorker(service);

    return {
      ...worker,
      addEventListener: (type: 'error', listener: (event: Event) => void) => {
        worker.addEventListener(type, listener);

        if (service === 'features') {
          listener(new Event(type));
        }
      },
    };
  }, ctx.recordStates);

  await ctx.answer('game');

  await ready;

  expect(ctx.seen.at(-1)?.features).toStrictEqual({ kind: 'failed', why: null });
});

test('it replaces a features worker that is silent for 10 seconds after the game answers', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  await ctx.answer('game');

  await ready;

  jest.advanceTimersByTime(9999);

  const before = [...ctx.log];

  jest.advanceTimersByTime(1);

  const silent = ctx.seen.at(-1)?.features;

  await ctx.answer('game');
  await ctx.answer('features');

  expect({ before, silent, after: ctx.log, last: ctx.seen.at(-1)?.features }).toStrictEqual({
    before: ['open game', 'open features'],
    silent: { kind: 'silent', why: null },
    after: ['open game', 'open features', 'end features', 'open features'],
    last: { kind: 'ready', why: null },
  });
});

test('it gives each features worker the same 10 seconds after failed starts', async () => {
  const ctx = setupTest();

  await Promise.all([startWorkers(ctx.openWorker, ctx.recordStates), ctx.answer('game')]);

  const opened: Array<number> = [];
  const timers: Array<number> = [];

  for (const message of ['damaged', 'damaged', 'damaged']) {
    ctx.fail('features', message);
    timers.push(jest.getTimerCount());
    jest.advanceTimersByTime(9999);
    opened.push(ctx.log.filter((line) => line === 'open features').length);
    jest.advanceTimersByTime(1);
    timers.push(jest.getTimerCount());

    await ctx.answer('game');
  }

  expect({ opened, timers }).toStrictEqual({ opened: [1, 2, 3], timers: [1, 1, 1, 1, 1, 1] });

  expect(ctx.log.slice(-4)).toStrictEqual([
    'end features',
    'open features',
    'end features',
    'open features',
  ]);

  expect(ctx.seen).toStrictEqual([
    { game: { kind: 'ready', why: null }, features: { kind: 'starting', why: null } },
    { game: { kind: 'ready', why: null }, features: { kind: 'failed', why: 'damaged' } },
  ]);
});

test('it keeps one timer from a normal start through the next health check', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);
  const timers = [jest.getTimerCount()];

  await ctx.answer('game');

  timers.push(jest.getTimerCount());

  await ctx.answer('features');

  timers.push(jest.getTimerCount());

  await ready;

  jest.advanceTimersByTime(10_000);
  timers.push(jest.getTimerCount());

  await ctx.answer('features');

  timers.push(jest.getTimerCount());

  await ctx.answer('game');

  timers.push(jest.getTimerCount());

  expect(timers).toStrictEqual([1, 1, 1, 1, 1, 1]);
});

test('it ignores a late error from a features worker that it replaced', async () => {
  const ctx = setupTest();

  await Promise.all([startWorkers(ctx.openWorker, ctx.recordStates), ctx.answer('game')]);

  jest.advanceTimersByTime(10_000);
  ctx.fail('features', 'late', 0);

  expect(ctx.seen.at(-1)?.features).toStrictEqual({ kind: 'silent', why: null });
});

test('it keeps the features worker while the game is silent too', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  jest.advanceTimersByTime(60_000);

  await ctx.answer('game');

  await ready;

  jest.advanceTimersByTime(9999);

  await ctx.answer('features');

  expect(ctx.log).toStrictEqual(['open game', 'open features']);
});

test('it keeps a features worker that answers after two game replies', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  await ctx.answer('game');
  await ctx.answer('game');

  const waiting = jest.getTimerCount();

  await ctx.answer('features');

  await ready;

  const answered = jest.getTimerCount();

  jest.advanceTimersByTime(10_000);

  expect({ waiting, answered, log: ctx.log }).toStrictEqual({
    waiting: 1,
    answered: 1,
    log: ['open game', 'open features'],
  });
});

test('it keeps the 10-second deadline when the game answers again before it', async () => {
  const ctx = setupTest();

  await Promise.all([startWorkers(ctx.openWorker, ctx.recordStates), ctx.answer('game')]);

  jest.advanceTimersByTime(5000);

  await ctx.answer('game');

  jest.advanceTimersByTime(5000);

  expect(ctx.log).toStrictEqual(['open game', 'open features', 'end features', 'open features']);
});

test('it reports a game that stops answering, and keeps both workers until it answers', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  await ctx.answer('game');
  await ctx.answer('features');

  await ready;

  jest.advanceTimersByTime(10_000);

  await ctx.answer('features');

  jest.advanceTimersByTime(60_000);

  const stalled = ctx.seen.at(-1)?.game;
  const timers = [jest.getTimerCount()];

  await ctx.answer('game');

  timers.push(jest.getTimerCount());

  expect({ stalled, last: ctx.seen.at(-1)?.game, log: ctx.log, timers }).toStrictEqual({
    stalled: { kind: 'silent', why: null },
    last: { kind: 'ready', why: null },
    log: ['open game', 'open features'],
    timers: [0, 1],
  });
});

test('it reports a game that never answers from its start, and is ready once it does', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  jest.advanceTimersByTime(10_000);

  const hung = ctx.seen.at(-1)?.game;

  await ctx.answer('game');

  await ready;

  expect({ hung, last: ctx.seen.at(-1)?.game }).toStrictEqual({
    hung: { kind: 'silent', why: null },
    last: { kind: 'ready', why: null },
  });
});

test('it hands over its port to each worker, and the port to one that replaces a silent one', async () => {
  const ctx = setupTest();
  const opened: Array<[string, MessagePort]> = [];

  const ready = startWorkers(ctx.openWorker, ctx.recordStates, (service, port) => {
    opened.push([service, port]);
  });

  await ctx.answer('game');

  await ready;

  jest.advanceTimersByTime(10_000);

  expect(opened.map(([service]) => service)).toStrictEqual(['game', 'features', 'features']);
  expect(new Set(opened.map(([, port]) => port)).size).toBe(3);
});

test('it replaces a features worker that goes silent after it was ready', async () => {
  const ctx = setupTest();
  const ready = startWorkers(ctx.openWorker, ctx.recordStates);

  await ctx.answer('game');
  await ctx.answer('features');

  await ready;

  jest.advanceTimersByTime(10_000);

  await ctx.answer('game');

  jest.advanceTimersByTime(10_000);

  expect(ctx.log).toStrictEqual(['open game', 'open features', 'end features', 'open features']);
  expect(ctx.seen.at(-1)?.features).toStrictEqual({ kind: 'silent', why: null });
});
