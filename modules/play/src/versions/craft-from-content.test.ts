import { expect, test } from 'bun:test';
import { hashItemContent } from '@vers/item';
import type { ItemContent } from '@vers/item';
import { buildContent } from '@vers/rules/fixtures';
import { craftFromContent } from './craft-from-content';

function setupTest() {
  const item = {
    id: 'sword',
    base: 'rusty-sword',
    baseLines: [],
    class: 'sword',
    rarity: 'common',
    slots: 2,
    affixes: [],
    madeFrom: [],
  } as const;

  const content: ItemContent = {
    ...buildContent().items,
    crafts: [
      {
        name: 'crafting/sharpen',
        title: 'Sharpen',
        fits: ['sword'],
        price: [{ name: 'gold', amount: 50 }],
        change: { kind: 'add', affixes: ['keen'] },
      },
    ],
  };

  return {
    content,
    input: {
      item,
      craft: 'crafting/sharpen',
      revision: hashItemContent(content),
      craftKey: new Uint8Array(32),
    },
  };
}

test('it makes the item under the recipe that the player saw', () => {
  const ctx = setupTest();

  expect(craftFromContent(ctx.content, ctx.input)).toStrictEqual({
    kind: 'made',
    item: {
      ...ctx.input.item,
      id: '131eb3bfc8b23b603e6a8309555f0e057643801f0c711f63fea7e2d515659243',
      affixes: [
        {
          affix: 'keen',
          group: 'damage',
          roll: 268,
          line: { stat: 'fight/damage', amount: 634 },
        },
      ],
      madeFrom: ['sword'],
    },
  });
});

test('it refuses the recipe of an older revision', () => {
  const ctx = setupTest();
  const affixes = ctx.content.affixes.map((affix) => ({ ...affix, weight: affix.weight + 1 }));

  expect(craftFromContent({ ...ctx.content, affixes }, ctx.input)).toStrictEqual({
    kind: 'changed',
  });
});

test('it says that a craft the content lacks does not fit', () => {
  const ctx = setupTest();
  const input = { ...ctx.input, craft: 'crafting/other' };

  expect(craftFromContent(ctx.content, input)).toStrictEqual({ kind: 'does-not-fit' });
});

test('it refuses every craft before the game holds any content', () => {
  const ctx = setupTest();

  expect(craftFromContent(null, ctx.input)).toStrictEqual({ kind: 'changed' });
});
