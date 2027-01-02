import { expect, mock, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createSavedCopy } from './create-saved-copy';
import type { CopyQuestion, CopyWorker } from './types';

function setupTest() {
  const clock = createFakeClock();
  const reload = mock(() => {});
  const readNewestPage = mock(() => Promise.resolve<string | null>(null));

  const builds = new Map<CopyWorker, string>();
  const refusing = new Set<CopyWorker>();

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

  const register = mock(() => Promise.resolve(registration));

  const copy = createSavedCopy({
    register,
    ask: (worker, question) => {
      asked.push(question.kind);

      const isGranted =
        question.kind === 'take-over'
          ? !refusing.has(worker)
          : builds.get(worker) === question.path;

      return Promise.resolve(isGranted);
    },
    ownFile: '/play/assets/own.js',
    clock,
    readNewestPage,
    reload,
    runLater: (task) => {
      running.push(task());
    },
  });

  return {
    clock,
    readNewestPage,
    refusing,
    reload,
    copy,
    register,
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

  const updating = ctx.copy.update();

  await waitFor(() => {
    expect(ctx.asked).toContain('take-over');
  });

  const reloadsBefore = ctx.reload.mock.calls.length;

  newer.dispatchEvent(new Event('statechange'));

  const isOpening = await updating;

  expect({ isOpening, reloadsBefore, reloads: ctx.reload.mock.calls.length }).toStrictEqual({
    isOpening: true,
    reloadsBefore: 0,
    reloads: 1,
  });
});

test.each([
  { site: 'a newer page', page: '<script src="/play/assets/newer.js">', opens: true, reloads: 1 },
  { site: 'its own page', page: '<script src="/play/assets/own.js">', opens: false, reloads: 0 },
  { site: 'no page', page: null, opens: false, reloads: 0 },
])('it reloads $reloads times for an update when the site gives $site', async (row) => {
  const ctx = setupTest();

  ctx.readNewestPage.mockResolvedValue(row.page);

  ctx.registration.active = ctx.createWorker('/play/assets/own.js');

  await ctx.copy.start();

  const isOpening = await ctx.copy.update();

  expect([isOpening, ctx.reload.mock.calls.length]).toStrictEqual([row.opens, row.reloads]);
});

test.each([
  { site: 'a newer page', page: '<script src="/play/assets/newest.js">', opens: true, reloads: 1 },
  { site: 'no page', page: null, opens: false, reloads: 0 },
])('it reloads $reloads times past a refusing build when the site gives $site', async (row) => {
  const ctx = setupTest();
  const stuck = ctx.createWorker('/play/assets/newer.js');

  ctx.refusing.add(stuck);
  ctx.readNewestPage.mockResolvedValue(row.page);

  ctx.registration.active = ctx.createWorker('/play/assets/own.js');
  ctx.registration.waiting = stuck;

  await ctx.copy.start();

  const isOpening = await ctx.copy.update();

  expect([isOpening, ctx.reload.mock.calls.length]).toStrictEqual([row.opens, row.reloads]);
});

test('it opens nothing when the build that waits is its own, and the site gives no page', async () => {
  const ctx = setupTest();

  ctx.registration.active = ctx.createWorker('/play/assets/older.js');

  await ctx.copy.start();

  const own = ctx.createWorker('/play/assets/own.js');

  ctx.registration.waiting = own;

  const updating = ctx.copy.update();

  own.dispatchEvent(new Event('statechange'));

  const isOpening = await updating;

  expect([isOpening, ctx.reload.mock.calls.length]).toStrictEqual([false, 0]);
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

test('it saves the game on a second try when the first one is cut off', async () => {
  const ctx = setupTest();

  ctx.register.mockRejectedValueOnce(new TypeError('load failed'));

  ctx.registration.active = ctx.createWorker('/play/assets/own.js');

  const starting = ctx.copy.start();

  await waitFor(() => {
    expect(ctx.clock.countPending()).toBe(1);
  });

  ctx.clock.advance(10_000);

  await starting;

  expect(ctx.copy.read()).toStrictEqual({ isSaved: true, hasUpdate: false });
});

test('it reports that the game cannot be saved once a second try fails', async () => {
  const ctx = setupTest();

  ctx.register.mockRejectedValueOnce(new TypeError('cut off'));
  ctx.register.mockRejectedValueOnce(new TypeError('load failed'));

  const starting = ctx.copy.start();

  await waitFor(() => {
    expect(ctx.clock.countPending()).toBe(1);
  });

  ctx.clock.advance(10_000);

  await expect(starting).rejects.toThrow('load failed');
});

test('it saves nothing in a browser with no service workers', async () => {
  const copy = createSavedCopy({
    register: null,
    ask: () => Promise.resolve(true),
    ownFile: '/play/assets/own.js',
    clock: createFakeClock(),
    readNewestPage: () => Promise.resolve(null),
    reload: () => {},
    runLater: () => {},
  });

  await copy.start();

  expect(copy.read()).toStrictEqual({ isSaved: false, hasUpdate: false });
});
