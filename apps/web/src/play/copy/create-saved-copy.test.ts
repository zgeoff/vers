import { expect, mock, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createSavedCopy } from './create-saved-copy';
import type { CopyQuestion, CopyWorker } from './types';

function setupTest() {
  const clock = createFakeClock();
  const reload = mock(() => {});

  const builds = new Map<CopyWorker, string>();

  const asked: Array<CopyQuestion['kind']> = [];
  const running: Array<Promise<void>> = [];

  const workers: Record<'active' | 'installing' | 'waiting', CopyWorker | null> = {
    active: null,
    installing: null,
    waiting: null,
  };

  const registration = Object.assign(new EventTarget(), workers, {
    update: mock(() => Promise.resolve()),
  });

  const copy = createSavedCopy({
    register: () => Promise.resolve(registration),
    ask: (worker, question) => {
      asked.push(question.kind);

      return Promise.resolve(question.kind === 'take-over' || builds.get(worker) === question.path);
    },
    ownFile: '/play/assets/own.js',
    clock,
    reload,
    runLater: (task) => {
      running.push(task());
    },
  });

  return {
    clock,
    reload,
    copy,
    registration,
    asked,
    createWorker: (file: string) => {
      const worker = Object.assign(new EventTarget(), { postMessage: () => {} });

      builds.set(worker, file);

      return worker;
    },
    settle: () => Promise.all(running),
  };
}

test('it says that the game is saved once the worker of this build is active', async () => {
  const ctx = setupTest();
  const worker = ctx.createWorker('/play/assets/own.js');
  const onChange = mock(() => {});

  ctx.registration.installing = worker;

  ctx.copy.subscribe(onChange);

  await ctx.copy.start();

  ctx.registration.installing = null;
  ctx.registration.active = worker;

  worker.dispatchEvent(new Event('statechange'));

  await ctx.settle();

  expect(ctx.copy.read()).toStrictEqual({ isSaved: true, hasUpdate: false });
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('it offers an update while the worker of another build waits', async () => {
  const ctx = setupTest();

  ctx.registration.active = ctx.createWorker('/play/assets/own.js');
  ctx.registration.waiting = ctx.createWorker('/play/assets/newer.js');

  await ctx.copy.start();

  expect(ctx.copy.read()).toStrictEqual({ isSaved: true, hasUpdate: true });
  expect(ctx.asked).not.toContain('take-over');
});

test('it has the waiting worker of its own build take over from an older one', async () => {
  const ctx = setupTest();

  ctx.registration.active = ctx.createWorker('/play/assets/older.js');
  ctx.registration.waiting = ctx.createWorker('/play/assets/own.js');

  await ctx.copy.start();

  expect(ctx.copy.read()).toStrictEqual({ isSaved: false, hasUpdate: false });
  expect(ctx.asked).toContain('take-over');
});

test('it reloads for an update only once the newer build has taken over', async () => {
  const ctx = setupTest();
  const newer = ctx.createWorker('/play/assets/newer.js');

  ctx.registration.active = ctx.createWorker('/play/assets/own.js');
  ctx.registration.waiting = newer;

  await ctx.copy.start();

  ctx.copy.update();

  await waitFor(() => {
    expect(ctx.asked).toContain('take-over');
  });

  const reloadsBefore = ctx.reload.mock.calls.length;

  newer.dispatchEvent(new Event('statechange'));

  await ctx.settle();

  expect({ reloadsBefore, reloads: ctx.reload.mock.calls.length }).toStrictEqual({
    reloadsBefore: 0,
    reloads: 1,
  });
});

test('it reloads at once for an update that only the server has', async () => {
  const ctx = setupTest();

  ctx.registration.active = ctx.createWorker('/play/assets/own.js');

  await ctx.copy.start();

  ctx.copy.update();

  await ctx.settle();

  expect(ctx.reload).toHaveBeenCalledTimes(1);
});

test('it checks for a newer build each hour, with or without a connection', async () => {
  const ctx = setupTest();

  ctx.registration.update.mockRejectedValueOnce(new TypeError('no connection'));

  await ctx.copy.start();

  ctx.clock.advance(3_600_000);

  await ctx.settle();

  ctx.clock.advance(3_600_000);

  await ctx.settle();

  expect(ctx.registration.update).toHaveBeenCalledTimes(2);
});

test('it saves nothing in a browser with no service workers', async () => {
  const copy = createSavedCopy({
    register: null,
    ask: () => Promise.resolve(true),
    ownFile: '/play/assets/own.js',
    clock: createFakeClock(),
    reload: () => {},
    runLater: () => {},
  });

  await copy.start();

  expect(copy.read()).toStrictEqual({ isSaved: false, hasUpdate: false });
});
