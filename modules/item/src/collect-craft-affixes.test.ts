import { expect, test } from 'bun:test';
import { collectCraftAffixes } from './collect-craft-affixes';
import type { Item, ItemContent } from './types';

function setupTest() {
  const shared = { weight: 1, line: { stat: 'fight/life', least: 1, most: 2 } } as const;

  const content: ItemContent = {
    rarities: [],
    bases: [],
    affixes: [
      { ...shared, name: 'keen', title: 'Keen', group: 'damage', fits: ['sword'] },
      { ...shared, name: 'jagged', title: 'Jagged', group: 'bleeding', fits: ['sword'] },
      { ...shared, name: 'padded', title: 'Padded', group: 'armour', fits: ['body-armour'] },
      { ...shared, name: 'sturdy', title: 'Sturdy', group: 'life', fits: ['sword'] },
    ],
    crafts: [
      {
        name: 'smith/sharpen',
        title: 'Sharpen',
        fits: ['sword'],
        price: [{ name: 'gold', amount: 50 }],
        change: { kind: 'add', affixes: ['keen', 'jagged', 'padded'] },
      },
    ],
  };

  const sword: Item = {
    id: 'sword-1',
    base: 'rusty-sword',
    baseLines: [],
    class: 'sword',
    rarity: 'magic',
    slots: 2,
    affixes: [],
    madeFrom: [],
  };

  const keen = {
    affix: 'keen',
    group: 'damage',
    roll: 1,
    line: { stat: 'fight/life', amount: 1 },
  } as const;

  return { content, sword, keen };
}

test('it lists the affixes that the craft names and that fit the item', () => {
  const ctx = setupTest();
  const affixes = collectCraftAffixes(ctx.sword, 'smith/sharpen', ctx.content);

  expect(affixes.map((affix) => affix.name)).toStrictEqual(['keen', 'jagged']);
});

test('it leaves out an affix whose group is on the item', () => {
  const ctx = setupTest();
  const item = { ...ctx.sword, affixes: [ctx.keen] };
  const affixes = collectCraftAffixes(item, 'smith/sharpen', ctx.content);

  expect(affixes.map((affix) => affix.name)).toStrictEqual(['jagged']);
});

test('it lists none for an item with no empty slot', () => {
  const ctx = setupTest();
  const item = { ...ctx.sword, slots: 1, affixes: [ctx.keen] };

  expect(collectCraftAffixes(item, 'smith/sharpen', ctx.content)).toBeEmpty();
});

test('it lists none for a class that the craft does not fit', () => {
  const ctx = setupTest();
  const item = { ...ctx.sword, class: 'body-armour' };

  expect(collectCraftAffixes(item, 'smith/sharpen', ctx.content)).toBeEmpty();
});

test('it lists none for a craft that the content lacks', () => {
  const ctx = setupTest();

  expect(collectCraftAffixes(ctx.sword, 'smith/other', ctx.content)).toBeEmpty();
});
