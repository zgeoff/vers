import { expect, test } from 'bun:test';
import { pickRightUses } from './pick-right-uses';

test('it uses the right to a new item and retires the right to the one it replaces', () => {
  const uses = pickRightUses(
    [
      { rightID: 'one', itemID: 'sword', state: 'ready', hash: 'hash', lastPosition: null },
      { rightID: 'two', itemID: 'axe', state: 'ready', hash: 'hash', lastPosition: null },
    ],
    ['sword'],
    ['axe'],
  );

  expect(uses).toStrictEqual({ usedIDs: ['two'], retiredIDs: ['one'] });
});

test('it keeps the right to an item that stays on', () => {
  const uses = pickRightUses(
    [
      { rightID: 'one', itemID: 'sword', state: 'ready', hash: 'hash', lastPosition: null },
      { rightID: 'two', itemID: 'vest', state: 'ready', hash: 'hash', lastPosition: null },
    ],
    ['sword', 'vest'],
    ['sword'],
  );

  expect(uses).toStrictEqual({ usedIDs: ['one'], retiredIDs: ['two'] });
});

test('it uses the newer right to an item whose old right went back', () => {
  const uses = pickRightUses(
    [
      { rightID: 'one', itemID: 'sword', state: 'returned', hash: 'hash', lastPosition: 4 },
      { rightID: 'two', itemID: 'sword', state: 'ready', hash: 'hash', lastPosition: null },
    ],
    [],
    ['sword'],
  );

  expect(uses).toStrictEqual({ usedIDs: ['two'], retiredIDs: [] });
});
