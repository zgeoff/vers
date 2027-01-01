import { expect, test } from 'bun:test';
import { buildMockSnapshot } from '../test-utils/build-mock-snapshot';
import type { DeviceStatus } from '../types';
import { createWatch } from './create-watch';

function setupTest() {
  const idle: DeviceStatus = {
    mustSignIn: false,
    mustUpdate: false,
    isOffline: false,
    playsUntilMs: null,
    doing: { kind: 'idle' },
  };

  const watch = createWatch(idle);

  return { idle, watch, items: watch.read() };
}

test('it gives the current status first', async () => {
  const ctx = setupTest();

  ctx.watch.publishChange();

  const first = await ctx.items.next();
  const second = await ctx.items.next();

  expect([first.value, second.value]).toStrictEqual([
    { kind: 'status', status: ctx.idle },
    { kind: 'changed' },
  ]);
});

test('it gives a slow page only the newest frame, before the change that ends its stage', async () => {
  const ctx = setupTest();

  const shown = {
    stageID: '0_0:0:0',
    activityID: 'map-fight',
    end: 'running',
    cause: null,
    closeID: null,
    hits: [],
  } as const;

  const older = { ...shown, frame: buildMockSnapshot({ atMs: 100 }) };
  const newer = { ...shown, frame: buildMockSnapshot({ atMs: 200 }) };

  await ctx.items.next();

  ctx.watch.publishFrame(older);
  ctx.watch.publishFrame(newer);
  ctx.watch.publishChange();

  const first = await ctx.items.next();
  const second = await ctx.items.next();

  expect([first.value, second.value]).toStrictEqual([
    { kind: 'frame', ...newer },
    { kind: 'changed' },
  ]);
});

test("it gives the end of one stage, the change and the next stage's frame in the order they came", async () => {
  const ctx = setupTest();

  const ending = {
    stageID: '0_0:0:0',
    activityID: 'map-fight',
    end: 'won',
    cause: null,
    closeID: 'close',
    hits: [],
    frame: buildMockSnapshot({ atMs: 2501 }),
  } as const;

  const next = {
    stageID: '0_0:1:0',
    activityID: 'map-fight',
    end: 'running',
    cause: null,
    closeID: null,
    hits: [],
    frame: buildMockSnapshot({ atMs: 0 }),
  } as const;

  await ctx.items.next();

  ctx.watch.publishFrame(ending);
  ctx.watch.publishChange();
  ctx.watch.publishFrame(next);
  ctx.watch.publishChange();

  const first = await ctx.items.next();
  const second = await ctx.items.next();
  const third = await ctx.items.next();

  expect([first.value, second.value, third.value]).toStrictEqual([
    { kind: 'frame', ...ending },
    { kind: 'changed' },
    { kind: 'frame', ...next },
  ]);
});

test('it says nothing of a status that came and went before the page read it', async () => {
  const ctx = setupTest();

  await ctx.items.next();

  ctx.watch.publishStatus({
    mustSignIn: false,
    mustUpdate: false,
    isOffline: false,
    playsUntilMs: null,
    doing: { kind: 'playing' },
  });

  ctx.watch.publishStatus(ctx.idle);
  ctx.watch.publishChange();

  const next = await ctx.items.next();

  expect(next.value).toStrictEqual({ kind: 'changed' });
});

test('it repeats no status that says the same', async () => {
  const ctx = setupTest();

  await ctx.items.next();

  ctx.watch.publishStatus({
    mustSignIn: false,
    mustUpdate: false,
    isOffline: false,
    playsUntilMs: null,
    doing: { kind: 'idle' },
  });

  ctx.watch.publishStatus({
    mustSignIn: true,
    mustUpdate: false,
    isOffline: false,
    playsUntilMs: null,
    doing: { kind: 'idle' },
  });

  const next = await ctx.items.next();

  expect(next.value).toStrictEqual({
    kind: 'status',
    status: {
      mustSignIn: true,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    },
  });
});

test('it ends a page that is waiting', async () => {
  const ctx = setupTest();

  await ctx.items.next();

  const waiting = ctx.items.next();

  ctx.watch.end();

  const last = await waiting;

  expect(last.done).toBeTrue();
});

test('it keeps each fight that was started or won for a page that reads late', async () => {
  const ctx = setupTest();

  await ctx.items.next();

  ctx.watch.publishFight({ kind: 'fight-won', openID: 'open-1' });
  ctx.watch.publishFight({ kind: 'fight-won', openID: 'open-2' });

  const first = await ctx.items.next();
  const second = await ctx.items.next();

  expect([first.value, second.value]).toStrictEqual([
    { kind: 'fight-won', openID: 'open-1' },
    { kind: 'fight-won', openID: 'open-2' },
  ]);
});
