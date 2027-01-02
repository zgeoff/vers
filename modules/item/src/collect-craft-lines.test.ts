import { expect, test } from 'bun:test';
import { collectCraftLines } from './collect-craft-lines';
import type { Item, ItemContent } from './types';

function setupTest() {
  const content: ItemContent = {
    rarities: [],
    bases: [],
    affixes: [
      {
        name: 'jagged',
        title: 'Jagged',
        group: 'bleeding',
        weight: 1,
        fits: ['sword'],
        line: { stat: 'bleeding/chance', least: 200_000, most: 400_000 },
      },
      {
        name: 'keen',
        title: 'Keen',
        group: 'damage',
        weight: 3,
        fits: ['sword'],
        line: { stat: 'fight/damage', least: 2000, most: 4000 },
      },
    ],
    crafts: [
      {
        name: 'smith/sharpen',
        title: 'Sharpen',
        fits: ['sword'],
        price: [{ name: 'gold', amount: 50 }],
        change: { kind: 'add', affixes: ['keen', 'jagged'] },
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

  return { content, sword };
}

test('it gives the range and the chance of each line that the craft may add', () => {
  const ctx = setupTest();

  expect(collectCraftLines(ctx.sword, 'smith/sharpen', ctx.content)).toStrictEqual([
    {
      affix: 'jagged',
      title: 'Jagged',
      stat: 'bleeding/chance',
      least: 200_000,
      most: 400_000,
      chance: 250_000,
    },
    {
      affix: 'keen',
      title: 'Keen',
      stat: 'fight/damage',
      least: 2000,
      most: 4000,
      chance: 750_000,
    },
  ]);
});

test('it gives no line for an item with no room', () => {
  const ctx = setupTest();
  const full = { ...ctx.sword, slots: 0 };

  expect(collectCraftLines(full, 'smith/sharpen', ctx.content)).toBeEmpty();
});
