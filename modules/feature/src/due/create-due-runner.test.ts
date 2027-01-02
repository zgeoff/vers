import { expect, onTestFinished, test } from 'bun:test';
import { z } from 'zod';
import { SHARED, createAvatarRows } from '../create-avatar-rows';
import { openTestFile } from '../test-utils/open-test-file';
import { createDueRunner } from './create-due-runner';

function setupTest() {
  const file = openTestFile().file;
  const clock = { nowMs: 1000 };

  const waiting = new Set<string>();

  onTestFinished(file.close);

  const openRows = (owner: string) => createAvatarRows(file, 'market', owner, z.string());

  // each start of the features service makes one
  const create = (onDue: (owner: string, id: string) => Promise<void>) =>
    createDueRunner({
      file,
      clock: { now: () => clock.nowMs },
      handlers: new Map([['market', onDue]]),
      isWaiting: (feature) => waiting.has(feature),
    });

  return { clock, waiting, openRows, create };
}

test('it hands over a row once its time has come, and no sooner', async () => {
  const ctx = setupTest();
  const handled: Array<[string, string]> = [];

  const run = ctx.create((owner, id) => {
    handled.push([owner, id]);
    ctx.openRows(owner).update(id, () => null);

    return Promise.resolve();
  });

  ctx.openRows(SHARED).update('late', () => 'sword', { dueAtMs: 3000 });
  ctx.openRows('ada').update('soon', () => 'axe', { dueAtMs: 2000 });

  await run();

  const atFirst = [...handled];

  ctx.clock.nowMs = 2000;

  await run();
  await run();

  expect([atFirst, handled]).toStrictEqual([[], [['ada', 'soon']]]);
});

test('it hands over a row whose time passed while the service was down', async () => {
  const ctx = setupTest();
  const handled: Array<string> = [];

  ctx.openRows(SHARED).update('listing', () => 'sword', { dueAtMs: 2000 });

  ctx.clock.nowMs = 9_000_000;

  const run = ctx.create((_owner, id) => {
    handled.push(id);

    return Promise.resolve();
  });

  await run();

  expect(handled).toStrictEqual(['listing']);
});

test('it keeps the rows of a feature that waits for the old holds of its name', async () => {
  const ctx = setupTest();
  const handled: Array<string> = [];

  const run = ctx.create((_owner, id) => {
    handled.push(id);

    return Promise.resolve();
  });

  ctx.openRows(SHARED).update('listing', () => 'sword', { dueAtMs: 1000 });
  ctx.waiting.add('market');

  await run();

  const whileWaiting = [...handled];

  ctx.waiting.clear();

  await run();

  expect([whileWaiting, handled]).toStrictEqual([[], ['listing']]);
});

test('it leaves a row alone once an update gives it no time', async () => {
  const ctx = setupTest();
  const handled: Array<string> = [];

  const run = ctx.create((_owner, id) => {
    handled.push(id);

    return Promise.resolve();
  });

  ctx.openRows(SHARED).update('listing', () => 'sword', { dueAtMs: 1000 });
  ctx.openRows(SHARED).update('listing', () => 'sold');

  await run();

  expect(handled).toStrictEqual([]);
});

test('it keeps the time of a row that is changed with all the others', async () => {
  const ctx = setupTest();
  const handled: Array<string> = [];

  const run = ctx.create((_owner, id) => {
    handled.push(id);

    return Promise.resolve();
  });

  ctx.openRows(SHARED).update('listing', () => 'sword', { dueAtMs: 1000 });
  ctx.openRows(SHARED).updateAll(() => 'axe');

  await run();

  expect(handled).toStrictEqual(['listing']);
});

test('it leaves a row that got a later time while the one before it was handled', async () => {
  const ctx = setupTest();
  const handled: Array<string> = [];

  const run = ctx.create((_owner, id) => {
    handled.push(id);
    ctx.openRows(SHARED).update('second', () => 'sold', { dueAtMs: 9000 });

    return Promise.resolve();
  });

  ctx.openRows(SHARED).update('first', () => 'sword', { dueAtMs: 10 });
  ctx.openRows(SHARED).update('second', () => 'axe', { dueAtMs: 20 });

  await run();

  expect(handled).toStrictEqual(['first']);
});

test('it hands over a row that fails slowly once in a pass', async () => {
  const ctx = setupTest();
  const handled: Array<string> = [];

  const run = ctx.create((_owner, id) => {
    handled.push(id);

    ctx.clock.nowMs += 60_000;
    throw new Error('No such listing');
  });

  ctx.openRows(SHARED).update('broken', () => 'sword', { dueAtMs: 10 });

  await expect(run()).rejects.toThrow(AggregateError);

  expect(handled).toStrictEqual(['broken']);
});

test('it goes on past a row that fails, tells of it, and comes back to it a minute later', async () => {
  const ctx = setupTest();
  const handled: Array<string> = [];

  const run = ctx.create((owner, id) => {
    handled.push(id);

    if (id === 'broken') {
      throw new Error('No such listing');
    }

    ctx.openRows(owner).update(id, () => null);

    return Promise.resolve();
  });

  ctx.openRows(SHARED).update('broken', () => 'sword', { dueAtMs: 10 });
  ctx.openRows(SHARED).update('fine', () => 'axe', { dueAtMs: 20 });

  await expect(run()).rejects.toThrow(AggregateError);

  ctx.clock.nowMs = 60_999;

  await run();

  const beforeTheMinute = [...handled];

  ctx.clock.nowMs = 61_000;

  await expect(run()).rejects.toThrow(AggregateError);

  expect([beforeTheMinute, handled]).toStrictEqual([
    ['broken', 'fine'],
    ['broken', 'fine', 'broken'],
  ]);
});
