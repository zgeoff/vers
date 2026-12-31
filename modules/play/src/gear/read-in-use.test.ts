import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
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
    bare: { weapon: null, 'body-armour': null },
    inUse: [{ itemID: 'sword', untilMs: null }],
  };
}

test('it names only the items that a live right covers', () => {
  const ctx = setupTest();

  expect(ctx.readUse(['sword', 'vest'])).toStrictEqual(ctx.inUse);
});

test('it frees an item that no play named once its right came back', () => {
  const ctx = setupTest();

  ctx.giveBack(ctx.right);

  expect(ctx.readUse(['sword'])).toStrictEqual([]);
});

test.each([
  ['an item it once wore', 'sword'],
  ['an item it never had a right to', 'crown'],
])('it lets no avatar lock %s by writing its ID into an entry', (_, itemID) => {
  const ctx = setupTest();

  ctx.giveBack(ctx.right);
  ctx.giveBack({ itemID, rightID: 'made-up' });

  const outcome = ctx.send([
    ctx.writeEntry({ kind: 'note', role: 'other', facts: [], body: `wear:${itemID}` }),
  ]);

  expect([outcome, ctx.readUse([itemID])]).toStrictEqual([{ kind: 'landed' }, []]);
});

test('it keeps an item in use while an entry that names it waits for its proof', () => {
  const ctx = setupTest();

  ctx.send([ctx.writeWear(ctx.fact)]);
  ctx.giveBack(ctx.right);

  const waiting = ctx.readUse(['sword']);

  ctx.settleAll(ctx.bare);

  expect([waiting, ctx.readUse(['sword'])]).toStrictEqual([ctx.inUse, []]);
});

test('it keeps an item in use while the proven build wears it', () => {
  const ctx = setupTest();

  ctx.send([ctx.writeWear(ctx.fact)]);
  ctx.settleAll({ ...ctx.bare, weapon: 'sword' });
  ctx.giveBack(ctx.right);

  expect(ctx.readUse(['sword'])).toStrictEqual(ctx.inUse);
});

test('it keeps an item in use until the close of the stage that opened with it is proven', () => {
  const ctx = setupTest();
  const wear = ctx.writeWear(ctx.fact);

  const start = ctx.writeEntry({
    kind: 'open-stage',
    role: 'opens',
    facts: wear.entry.facts,
  });

  ctx.send([wear, start]);
  ctx.settleAll(ctx.bare);
  ctx.giveBack(ctx.right);

  const open = ctx.readUse(['sword']);

  ctx.send([ctx.writeEntry({ kind: 'close-stage', role: 'closes', facts: [] })]);

  const closing = ctx.readUse(['sword']);

  ctx.settleAll(ctx.bare);

  expect({ open, closing, closed: ctx.readUse(['sword']) }).toStrictEqual({
    open: ctx.inUse,
    closing: ctx.inUse,
    closed: [],
  });
});

test('it frees the items of a deleted avatar', () => {
  const ctx = setupTest();

  ctx.remove();

  expect(ctx.readUse(['sword'])).toStrictEqual([]);
});
