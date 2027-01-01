import { expect, test } from 'bun:test';
import { buildRollStream } from '@vers/rolls';
import { readItemLines } from './read-item-lines';
import { rollItem } from './roll-item';
import type { ItemContent } from './types';

test('it keeps resolved lines when the source changes or disappears', () => {
  const base: { stat: 'fight/damage' | 'fight/life'; amount: number } = {
    stat: 'fight/damage',
    amount: 2000,
  };

  const range: { stat: 'fight/damage' | 'fight/life'; least: number; most: number } = {
    stat: 'fight/life',
    least: 1000,
    most: 10_000,
  };

  const content = {
    rarities: [{ name: 'magic', title: 'Magic', weight: 1, least: 1, most: 1 }],
    bases: [{ name: 'blade', title: 'Blade', class: 'sword', slots: 1, lines: [base] }],
    affixes: [
      { name: 'sturdy', title: 'Sturdy', group: 'life', weight: 1, fits: ['sword'], line: range },
    ],
    crafts: [],
  };

  const rolls = { rollRange: (_: number, maximum: number) => (maximum === 999 ? 858 : maximum) };
  const first = rollItem({ id: 'first', base: 'blade', content, rolls });

  base.stat = 'fight/life';
  base.amount = 4000;
  range.stat = 'fight/damage';
  range.least = 100;
  range.most = 1000;

  const second = rollItem({ id: 'second', base: 'blade', content, rolls });

  content.bases.length = 0;
  content.affixes.length = 0;

  expect([first, second]).toStrictEqual([
    {
      id: 'first',
      base: 'blade',
      baseLines: [{ stat: 'fight/damage', amount: 2000 }],
      class: 'sword',
      rarity: 'magic',
      slots: 1,
      affixes: [
        { affix: 'sturdy', group: 'life', roll: 858, line: { stat: 'fight/life', amount: 8730 } },
      ],
      madeFrom: [],
    },
    {
      id: 'second',
      base: 'blade',
      baseLines: [{ stat: 'fight/life', amount: 4000 }],
      class: 'sword',
      rarity: 'magic',
      slots: 1,
      affixes: [
        { affix: 'sturdy', group: 'life', roll: 858, line: { stat: 'fight/damage', amount: 873 } },
      ],
      madeFrom: [],
    },
  ]);
});

test.each([
  [0, 1000],
  [858, 8730],
  [999, 10_000],
])('it rounds sturdy at roll %i to %i life', (roll, amount) => {
  const item = rollItem({
    id: 'item',
    base: 'blade',
    content: {
      rarities: [{ name: 'magic', title: 'Magic', weight: 1, least: 1, most: 1 }],
      bases: [{ name: 'blade', title: 'Blade', class: 'sword', slots: 1, lines: [] }],
      affixes: [
        {
          name: 'sturdy',
          title: 'Sturdy',
          group: 'life',
          weight: 1,
          fits: ['sword'],
          line: { stat: 'fight/life', least: 1000, most: 10_000 },
        },
      ],
      crafts: [],
    },
    rolls: { rollRange: (_, maximum) => (maximum === 999 ? roll : maximum) },
  });

  expect(readItemLines(item)).toStrictEqual([{ stat: 'fight/life', amount }]);
});

test('it draws the rarity, the count, then each fitting affix by name, weight and unused group', () => {
  const line = { stat: 'fight/life', least: -500_000_000_000, most: 500_000_000_000 } as const;
  const spans: Array<[number, number]> = [];
  const draws = [70, 4, 3, 999, 0, 0];

  const item = rollItem({
    id: 'item',
    base: 'blade',
    content: {
      rarities: [
        { name: 'common', title: 'Common', weight: 70, least: 0, most: 0 },
        { name: 'magic', title: 'Magic', weight: 25, least: 1, most: 4 },
      ],
      bases: [{ name: 'blade', title: 'Blade', class: 'sword', slots: 10, lines: [] }],
      affixes: [
        { name: 'd', title: 'D', group: 'guard', weight: 5, fits: ['sword'], line },
        { name: 'c', title: 'C', group: 'power', weight: 1, fits: ['sword'], line },
        { name: 'b', title: 'B', group: 'power', weight: 3, fits: ['sword'], line },
        { name: 'a', title: 'A', group: 'armour', weight: 9, fits: ['vest'], line },
      ],
      crafts: [],
    },
    rolls: {
      rollRange: (least, most) => {
        spans.push([least, most]);

        return draws.shift() ?? -1;
      },
    },
  });

  expect({ item, spans }).toStrictEqual({
    spans: [
      [0, 94],
      [1, 4],
      [0, 8],
      [0, 999],
      [0, 4],
      [0, 999],
    ],
    item: {
      id: 'item',
      base: 'blade',
      baseLines: [],
      class: 'sword',
      rarity: 'magic',
      slots: 10,
      affixes: [
        {
          affix: 'c',
          group: 'power',
          roll: 999,
          line: { stat: 'fight/life', amount: 500_000_000_000 },
        },
        {
          affix: 'd',
          group: 'guard',
          roll: 0,
          line: { stat: 'fight/life', amount: -500_000_000_000 },
        },
      ],
      madeFrom: [],
    },
  });
});

test('it never gives an item two affixes of one group, or more affixes than slots', () => {
  const line = { stat: 'fight/life', least: 1000, most: 10_000 } as const;

  const content: ItemContent = {
    rarities: [
      { name: 'common', title: 'Common', weight: 1, least: 0, most: 0 },
      { name: 'rare', title: 'Rare', weight: 9, least: 1, most: 4 },
    ],
    bases: [{ name: 'blade', title: 'Blade', class: 'sword', slots: 2, lines: [] }],
    affixes: [
      { name: 'flat-power', title: 'Flat power', group: 'power', weight: 3, fits: ['sword'], line },
      {
        name: 'share-power',
        title: 'Share power',
        group: 'power',
        weight: 1,
        fits: ['sword'],
        line,
      },
      { name: 'flat-guard', title: 'Flat guard', group: 'guard', weight: 3, fits: ['sword'], line },
      {
        name: 'share-guard',
        title: 'Share guard',
        group: 'guard',
        weight: 1,
        fits: ['sword'],
        line,
      },
    ],
    crafts: [],
  };

  const rolls = buildRollStream(new Uint8Array(32).fill(7));

  const items = Array.from({ length: 10_000 }, (_, index) =>
    rollItem({ id: String(index), base: 'blade', content, rolls }),
  );

  expect(items).toSatisfyAll((item: ReturnType<typeof rollItem>) => {
    const groups = item.affixes.map(
      (entry) => content.affixes.find((affix) => affix.name === entry.affix)?.group,
    );

    return (
      groups.length <= 2 &&
      new Set(groups).size === groups.length &&
      (item.rarity === 'common') === (groups.length === 0) &&
      item.affixes.every(
        (entry) => entry.line.amount === Math.round(1000 + (9000 * entry.roll) / 999),
      )
    );
  });

  expect(new Set(items.map((item) => item.affixes.length))).toStrictEqual(new Set([0, 1, 2]));
});
