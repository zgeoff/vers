import { expect, test } from 'bun:test';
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
    bases: [{ name: 'blade', title: 'Blade', class: 'sword', slots: 1, lines: [base] }],
    affixes: [{ name: 'sturdy', fits: ['sword'], line: range }],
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
      class: 'sword',
      madeFrom: [],
      baseLines: [{ stat: 'fight/damage', amount: 2000 }],
      affixes: [{ affix: 'sturdy', roll: 858, line: { stat: 'fight/life', amount: 8730 } }],
    },
    {
      id: 'second',
      base: 'blade',
      class: 'sword',
      madeFrom: [],
      baseLines: [{ stat: 'fight/life', amount: 4000 }],
      affixes: [{ affix: 'sturdy', roll: 858, line: { stat: 'fight/damage', amount: 873 } }],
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
      bases: [{ name: 'blade', title: 'Blade', class: 'sword', slots: 1, lines: [] }],
      affixes: [
        {
          name: 'sturdy',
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

test('it rolls sorted fitting affixes only once, stopping when none remain', () => {
  const line = { stat: 'fight/life', least: -500_000_000_000, most: 500_000_000_000 } as const;

  const content: ItemContent = {
    bases: [{ name: 'blade', title: 'Blade', class: 'sword', slots: 10, lines: [] }],
    affixes: [
      { name: 'third', fits: ['sword'], line },
      { name: 'first', fits: ['vest'], line },
      { name: 'second', fits: ['sword'], line },
    ],
    crafts: [],
  };

  const draws = [10, 0, 999, 0, 0];

  const item = rollItem({
    id: 'item',
    base: 'blade',
    content,
    rolls: { rollRange: () => draws.shift() ?? -1 },
  });

  expect({ item, draws }).toStrictEqual({
    draws: [],
    item: {
      id: 'item',
      base: 'blade',
      class: 'sword',
      baseLines: [],
      madeFrom: [],
      affixes: [
        { affix: 'second', roll: 999, line: { stat: 'fight/life', amount: 500_000_000_000 } },
        { affix: 'third', roll: 0, line: { stat: 'fight/life', amount: -500_000_000_000 } },
      ],
    },
  });
});

test('it keeps every roll within range and never exceeds slots or repeats an affix over 10000 items', () => {
  const line = { stat: 'fight/life', least: 1000, most: 10_000 } as const;

  const affixes = ['first', 'second', 'third'].map((affix) => ({
    name: affix,
    fits: ['sword'],
    line,
  }));

  const items = Array.from({ length: 10_000 }, (_, index) =>
    rollItem({
      id: String(index),
      base: 'blade',
      content: {
        bases: [{ name: 'blade', title: 'Blade', class: 'sword', slots: 2, lines: [] }],
        affixes,
        crafts: [],
      },
      rolls: {
        rollRange: (_minimum, maximum) => (maximum === 999 ? index % 1000 : index % (maximum + 1)),
      },
    }),
  );

  expect(items).toSatisfyAll(
    (item: ReturnType<typeof rollItem>) =>
      item.affixes.length <= 2 &&
      new Set(item.affixes.map((entry) => entry.affix)).size === item.affixes.length &&
      item.affixes.every(
        (entry) => entry.line.amount === Math.round(1000 + (9000 * entry.roll) / 999),
      ),
  );
});
