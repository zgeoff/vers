import { expect, test } from 'bun:test';
import { createGearScenario } from '../test-utils/create-gear-scenario';

function setupTest() {
  const right = { itemID: 'sword', rightID: 'right-1' };

  const fact = {
    kind: 'wear',
    id: 'sword',
    class: 'weapon',
    lines: [{ stat: 'fight/damage', amount: 2000 }],
    rightID: 'right-1',
  } as const;

  return { ...createGearScenario(), right, fact };
}

test('it answers a repeated call with the same fact', () => {
  const ctx = setupTest();
  const first = ctx.prepare(ctx.right);

  expect([first, ctx.prepare(ctx.right)]).toStrictEqual([
    { kind: 'ready', fact: ctx.fact },
    { kind: 'ready', fact: ctx.fact },
  ]);
});

test('it refuses a repeated call once the item left the avatar', () => {
  const ctx = setupTest();

  ctx.prepare(ctx.right);
  ctx.items.clear();

  expect(ctx.prepare(ctx.right)).toStrictEqual({ kind: 'refused' });
});

test('it lists each live fact when the avatar opens', () => {
  const ctx = setupTest();

  ctx.prepare(ctx.right);
  ctx.prepare({ itemID: 'vest', rightID: 'right-2' });
  ctx.giveBack({ itemID: 'vest', rightID: 'right-2' });

  expect(ctx.open().gear).toStrictEqual([ctx.fact]);
});

test('it refuses an item that the ledger does not let the avatar wear', () => {
  const ctx = setupTest();
  const answer = ctx.prepare({ itemID: 'crown', rightID: 'right-1' });

  expect({ answer, gear: ctx.open().gear }).toStrictEqual({
    answer: { kind: 'refused' },
    gear: [],
  });
});

test('it refuses a right that already names another item', () => {
  const ctx = setupTest();

  ctx.prepare(ctx.right);

  expect(ctx.prepare({ itemID: 'vest', rightID: 'right-1' })).toStrictEqual({ kind: 'refused' });
});

test('it refuses a call that arrives after the right was returned', () => {
  const ctx = setupTest();

  ctx.giveBack(ctx.right);

  expect(ctx.prepare(ctx.right)).toStrictEqual({ kind: 'refused' });
});

test.each([
  ['a device that does not play the avatar', 'laptop', undefined],
  ['a history that the avatar does not play', 'phone', 'other'],
])('it refuses %s', (_, deviceID, historyID) => {
  const ctx = setupTest();

  expect(ctx.prepare(ctx.right, deviceID, historyID)).toStrictEqual({ kind: 'refused' });
});

test('it refuses one more right than an avatar can hold, until one comes back', () => {
  const ctx = setupTest();

  const filled = Array.from({ length: 100 }, (_, index) =>
    ctx.prepare({ itemID: 'sword', rightID: `right-${index}` }),
  );

  const extra = { itemID: 'sword', rightID: 'extra' };
  const refused = ctx.prepare(extra);

  ctx.giveBack({ itemID: 'sword', rightID: 'right-0' });

  expect({
    filled: new Set(filled.map((answer) => answer.kind)),
    refused: refused.kind,
    afterReturn: ctx.prepare(extra).kind,
  }).toStrictEqual({ filled: new Set(['ready']), refused: 'refused', afterReturn: 'ready' });
});
