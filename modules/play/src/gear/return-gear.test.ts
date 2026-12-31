import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { play } from '../storage/play';
import { createGearScenario } from '../test-utils/create-gear-scenario';

function setupTest() {
  const ctx = createGearScenario();
  const right = { itemID: 'sword', rightID: 'right-1' };
  const prepared = ctx.prepare(right);

  assert.ok(prepared.kind === 'ready');

  return {
    ...ctx,
    right,
    fact: prepared.fact,

    // returns rights to the vest named old-0 and up, each a millisecond later than the last
    giveBackMany: (count: number) => {
      for (let index = 0; index < count; index += 1) {
        ctx.clock.nowMs += 1;

        ctx.giveBack({ itemID: 'vest', rightID: `old-${index}` });
      }
    },
  };
}

test('it takes a repeated return', () => {
  const ctx = setupTest();
  const answers = [ctx.giveBack(ctx.right), ctx.giveBack(ctx.right)];

  expect({ answers, gear: ctx.open().gear }).toStrictEqual({
    answers: [{ kind: 'returned' }, { kind: 'returned' }],
    gear: [],
  });
});

test('it refuses a return that names another item', () => {
  const ctx = setupTest();

  expect(ctx.giveBack({ itemID: 'vest', rightID: 'right-1' })).toStrictEqual({ kind: 'refused' });
});

test('it refuses a return from the device that was replaced, and takes one from the new device', () => {
  const ctx = setupTest();

  ctx.signIn('laptop');

  const historyID = ctx.open('laptop').historyID;
  const answers = [ctx.giveBack(ctx.right), ctx.giveBack(ctx.right, 'laptop', historyID)];

  expect(answers).toStrictEqual([{ kind: 'refused' }, { kind: 'returned' }]);
});

test('it keeps the newest 1,000 returned rights and each one that waiting play names', () => {
  const ctx = setupTest();

  ctx.send([ctx.writeWear(ctx.fact)]);
  ctx.giveBack(ctx.right);
  ctx.giveBackMany(1001);

  const kept = ctx.file.read(
    play.selectFrom('play_rights').select('right_id').orderBy('returned_at_ms'),
  );

  expect([kept.length, kept[0]?.right_id, kept[1]?.right_id]).toStrictEqual([
    1001,
    'right-1',
    'old-1',
  ]);
});

test('it keeps an item that the proven build wears in use after 1,000 later returns', () => {
  const ctx = setupTest();

  ctx.send([ctx.writeWear(ctx.fact)]);
  ctx.settleAll({ weapon: 'sword', 'body-armour': null });
  ctx.giveBack(ctx.right);
  ctx.giveBackMany(1001);

  expect(ctx.readUse(['sword'])).toStrictEqual([{ itemID: 'sword', untilMs: null }]);
});
