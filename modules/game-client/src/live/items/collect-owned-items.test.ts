import { expect, test } from 'bun:test';
import { buildMockItem } from '../../test-utils/build-mock-item';
import { collectOwnedItems } from './collect-owned-items';

test('it lists what the avatar wears first and then the rarest, and says where each item is', () => {
  const items = collectOwnedItems({
    rows: [
      { kind: 'free', item: buildMockItem({ id: 'free' }) },
      {
        kind: 'held',
        item: buildMockItem({ id: 'sold', rarity: 'rare' }),
        feature: 'shop',
        holdID: 'a',
      },
      { kind: 'held', item: buildMockItem({ id: 'worn' }), feature: 'play', holdID: 'b' },
      { kind: 'held', item: buildMockItem({ id: 'ready' }), feature: 'play', holdID: 'c' },
    ],
    gear: {
      worn: { weapon: 'worn' },
      skillID: null,
      ready: [
        { itemID: 'worn', class: 'sword', lines: [] },
        { itemID: 'ready', class: 'sword', lines: [] },
      ],
    },
    words: {
      titles: [
        { kind: 'rarity', name: 'common', title: 'Common' },
        { kind: 'rarity', name: 'rare', title: 'Rare' },
        { kind: 'base', name: 'rusty-sword', title: 'Rusty sword' },
      ],
      stats: [],
    },
    slots: [],
  });

  expect(items.map((item) => [item.id, item.name, item.state])).toStrictEqual([
    ['worn', 'Common Rusty sword', 'worn'],
    ['sold', 'Rare Rusty sword', 'in-use'],
    ['free', 'Common Rusty sword', 'free'],
    ['ready', 'Common Rusty sword', 'ready'],
  ]);
});

test.each([
  { title: 'the game gave no list', rows: undefined },
  { title: "the game's list is older than the item", rows: [] },
])('it lists what the device keeps, by its slot, when $title', (testCase) => {
  const items = collectOwnedItems({
    rows: testCase.rows,
    gear: {
      worn: {},
      skillID: null,
      ready: [{ itemID: 'sword', class: 'sword', lines: [{ stat: 'fight/damage', amount: 2000 }] }],
    },
    words: { titles: [], stats: [{ stat: 'fight/damage', title: 'damage', unit: 'points' }] },
    slots: [{ slot: 'weapon', title: 'Weapon', takes: ['sword'] }],
  });

  expect(items).toStrictEqual([
    {
      id: 'sword',
      name: 'Weapon',
      lines: [{ id: '0 fight/damage', text: '+2 damage' }],
      class: 'sword',
      state: 'ready',
    },
  ]);
});

test('it tells two lines of one stat apart on an item that the device keeps', () => {
  const items = collectOwnedItems({
    rows: undefined,
    gear: {
      worn: { weapon: 'sword' },
      skillID: null,
      ready: [
        {
          itemID: 'sword',
          class: 'sword',
          lines: [
            { stat: 'fight/damage', amount: 2000 },
            { stat: 'fight/damage', amount: 1000 },
          ],
        },
      ],
    },
    words: { titles: [], stats: [{ stat: 'fight/damage', title: 'damage', unit: 'points' }] },
    slots: [{ slot: 'weapon', title: 'Weapon', takes: ['sword'] }],
  });

  expect(items[0]?.lines).toStrictEqual([
    { id: '0 fight/damage', text: '+2 damage' },
    { id: '1 fight/damage', text: '+1 damage' },
  ]);
});
