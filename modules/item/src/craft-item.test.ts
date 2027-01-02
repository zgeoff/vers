import { expect, test } from 'bun:test';
import { buildRollStream, deriveCraftKey } from '@vers/rolls';
import invariant from 'tiny-invariant';
import { craftItem } from './craft-item';
import { rollItem } from './roll-item';
import type { Item, ItemContent } from './types';

function setupTest() {
  const sword: Item = {
    id: `${'a'.repeat(64)}:7:rusty-sword`,
    base: 'rusty-sword',
    baseLines: [{ stat: 'fight/damage', amount: 2000 }],
    class: 'sword',
    rarity: 'magic',
    slots: 2,
    affixes: [
      { affix: 'keen', group: 'damage', roll: 477, line: { stat: 'fight/damage', amount: 739 } },
    ],
    madeFrom: [],
  };

  const content: ItemContent = {
    rarities: [{ name: 'magic', title: 'Magic', weight: 1, least: 1, most: 1 }],
    bases: [
      {
        name: 'rusty-sword',
        title: 'Rusty sword',
        class: 'sword',
        slots: 2,
        lines: [{ stat: 'fight/damage', amount: 2000 }],
      },
    ],
    affixes: [
      {
        name: 'jagged',
        title: 'Jagged',
        group: 'life',
        weight: 1,
        fits: ['sword'],
        line: { stat: 'fight/life', least: 50_000, most: 100_000 },
      },
      {
        name: 'keen',
        title: 'Keen',
        group: 'damage',
        weight: 1,
        fits: ['sword'],
        line: { stat: 'fight/damage', least: 500, most: 1000 },
      },
    ],
    crafts: [
      {
        name: 'crafting/sharpen',
        title: 'Sharpen',
        fits: ['sword'],
        price: [{ name: 'gold', amount: 50 }],
        change: { kind: 'add', affixes: ['jagged', 'keen'] },
      },
    ],
  };

  const craftKey = deriveCraftKey(new Uint8Array(32).fill(1), 'avatar1', sword.id);

  return { sword, content, craft: 'crafting/sharpen', craftKey };
}

test('it sharpens the sword of the worked example, and keeps everything the sword had', () => {
  const ctx = setupTest();
  const made = craftItem({ ...ctx, item: ctx.sword });

  expect(made).toStrictEqual({
    ...ctx.sword,
    id: 'f1e1b7e575e360e5c86a86ff9975968d7f98190d61410a6d9cb419944a96d34c',
    affixes: [
      ...ctx.sword.affixes,
      {
        affix: 'jagged',
        group: 'life',
        roll: 8,
        line: { stat: 'fight/life', amount: 50_400 },
      },
    ],
    madeFrom: [ctx.sword.id],
  });
});

test('it gives the same item each time it is asked with the same key', () => {
  const ctx = setupTest();
  const input = { ...ctx, item: ctx.sword };

  expect(craftItem(input)).toStrictEqual(craftItem(input));
});

test('it takes the new line from today’s content, and the old lines from the item', () => {
  const ctx = setupTest();

  const bases = ctx.content.bases.map((base) => ({
    ...base,
    lines: [{ stat: 'fight/damage', amount: 4000 } as const],
  }));

  const affixes: ItemContent['affixes'] = [
    {
      name: 'jagged',
      title: 'Jagged',
      group: 'life',
      weight: 1,
      fits: ['sword'],
      line: { stat: 'fight/life', least: 100_000, most: 150_000 },
    },
  ];

  const crafts = ctx.content.crafts.map((craft) => ({
    ...craft,
    change: { kind: 'add', affixes: ['jagged'] } as const,
  }));

  const made = craftItem({
    ...ctx,
    item: ctx.sword,
    content: { ...ctx.content, bases, affixes, crafts },
  });

  expect(made).toStrictEqual({
    ...ctx.sword,
    id: 'f1e1b7e575e360e5c86a86ff9975968d7f98190d61410a6d9cb419944a96d34c',
    affixes: [
      ...ctx.sword.affixes,
      {
        affix: 'jagged',
        group: 'life',
        roll: 8,
        line: { stat: 'fight/life', amount: 100_400 },
      },
    ],
    madeFrom: [ctx.sword.id],
  });
});

test('it refuses a craft that the content does not have', () => {
  const ctx = setupTest();

  expect(craftItem({ ...ctx, item: ctx.sword, craft: 'crafting/other' })).toBeNull();
});

test('it refuses an item of a class that the craft does not fit', () => {
  const ctx = setupTest();

  expect(craftItem({ ...ctx, item: { ...ctx.sword, class: 'body-armour' } })).toBeNull();
});

test('it refuses a craft on an item with no empty slot', () => {
  const ctx = setupTest();

  expect(craftItem({ ...ctx, item: { ...ctx.sword, slots: 1 } })).toBeNull();
});

test('it refuses a craft whose every affix shares a group with one on the item', () => {
  const ctx = setupTest();
  const affixes = ctx.content.affixes.map((affix) => ({ ...affix, group: 'damage' }));

  expect(craftItem({ ...ctx, item: ctx.sword, content: { ...ctx.content, affixes } })).toBeNull();
});

test('it crafts an old item by its own group and slots, once its affix and base are retired', () => {
  const ctx = setupTest();
  const [jagged] = ctx.content.affixes;
  const [sharpen] = ctx.content.crafts;

  invariant(jagged && sharpen);

  const content: ItemContent = {
    ...ctx.content,
    bases: [],
    affixes: [jagged, { ...jagged, name: 'honed', title: 'Honed', group: 'damage' }],
    crafts: [
      { ...sharpen, change: { kind: 'add', affixes: ['honed', 'jagged'] } },
      { ...sharpen, name: 'crafting/hone', change: { kind: 'add', affixes: ['honed'] } },
    ],
  };

  const made = [
    craftItem({ ...ctx, content, item: ctx.sword }),
    craftItem({ ...ctx, content, item: ctx.sword, craft: 'crafting/hone' }),
  ];

  expect(made).toStrictEqual([
    {
      ...ctx.sword,
      id: 'f1e1b7e575e360e5c86a86ff9975968d7f98190d61410a6d9cb419944a96d34c',
      affixes: [
        ...ctx.sword.affixes,
        {
          affix: 'jagged',
          group: 'life',
          roll: 8,
          line: { stat: 'fight/life', amount: 50_400 },
        },
      ],
      madeFrom: [ctx.sword.id],
    },
    null,
  ]);
});

test('it never gives an item two affixes of one group, or more affixes than slots', () => {
  const ctx = setupTest();
  const rolls = buildRollStream(new Uint8Array(32).fill(7));

  const made = Array.from({ length: 2000 }, (_, index) => {
    const item = rollItem({
      id: `drop-${index}`,
      base: 'rusty-sword',
      content: ctx.content,
      rolls,
    });

    const craftKey = new Uint8Array(32).fill(index % 256);

    return craftItem({ ...ctx, item, craftKey });
  });

  expect(
    new Set(made.map((item) => item?.affixes.map((entry) => entry.affix).join(','))),
  ).toStrictEqual(new Set(['jagged,keen', 'keen,jagged']));
});
