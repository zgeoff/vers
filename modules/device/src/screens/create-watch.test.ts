import { expect, test } from 'bun:test';
import { buildMockSnapshot } from '../test-utils/build-mock-snapshot';
import type { DeviceStatus } from '../types';
import { createWatch } from './create-watch';

function setupTest() {
  const idle: DeviceStatus = { mustSignIn: false, doing: { kind: 'idle' } };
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
  const older = { stageID: '0_0:0:0', hits: [], frame: buildMockSnapshot({ atMs: 100 }) };
  const newer = { stageID: '0_0:0:0', hits: [], frame: buildMockSnapshot({ atMs: 200 }) };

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

test('it repeats no status that says the same', async () => {
  const ctx = setupTest();

  await ctx.items.next();

  ctx.watch.publishStatus({ mustSignIn: false, doing: { kind: 'idle' } });
  ctx.watch.publishStatus({ mustSignIn: true, doing: { kind: 'idle' } });

  const next = await ctx.items.next();

  expect(next.value).toStrictEqual({
    kind: 'status',
    status: { mustSignIn: true, doing: { kind: 'idle' } },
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
