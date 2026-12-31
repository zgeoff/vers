import { expect, test } from 'bun:test';
import { readItemLines } from './read-item-lines';

test('it keeps the base and affix lines in order without their definitions', () => {
  expect(
    readItemLines({
      id: '1',
      base: 'blade',
      class: 'sword',
      rarity: 'magic',
      slots: 2,
      baseLines: [
        { stat: 'fight/damage', amount: 2000 },
        { stat: 'fight/life', amount: -100 },
      ],
      affixes: [
        { affix: 'sturdy', group: 'life', roll: 858, line: { stat: 'fight/life', amount: 8730 } },
        { affix: 'keen', group: 'damage', roll: 0, line: { stat: 'fight/damage', amount: 500 } },
      ],
      madeFrom: ['0'],
    }),
  ).toStrictEqual([
    { stat: 'fight/damage', amount: 2000 },
    { stat: 'fight/life', amount: -100 },
    { stat: 'fight/life', amount: 8730 },
    { stat: 'fight/damage', amount: 500 },
  ]);
});

test('it reads different amounts and stats for the same names and roll across a rebalance', () => {
  const original = {
    id: '1',
    base: 'blade',
    class: 'sword',
    rarity: 'magic',
    slots: 2,
    baseLines: [{ stat: 'fight/damage', amount: 2000 }],
    affixes: [
      { affix: 'sturdy', group: 'life', roll: 858, line: { stat: 'fight/life', amount: 8730 } },
    ],
    madeFrom: [],
  } as const;

  const later = {
    ...original,
    id: '2',
    baseLines: [{ stat: 'fight/life', amount: 4000 }],
    affixes: [
      { affix: 'sturdy', group: 'life', roll: 858, line: { stat: 'fight/damage', amount: 873 } },
    ],
  } as const;

  expect([later, original].map((item) => readItemLines(item))).toStrictEqual([
    [
      { stat: 'fight/life', amount: 4000 },
      { stat: 'fight/damage', amount: 873 },
    ],
    [
      { stat: 'fight/damage', amount: 2000 },
      { stat: 'fight/life', amount: 8730 },
    ],
  ]);
});

test('it returns a snapshot even when the source lines change', () => {
  const base = { stat: 'fight/damage' as const, amount: 2000 };
  const line = { stat: 'fight/life' as const, amount: 10_000 };

  const lines = readItemLines({
    id: '1',
    base: 'blade',
    class: 'sword',
    rarity: 'magic',
    slots: 2,
    baseLines: [base],
    affixes: [{ affix: 'sturdy', group: 'life', roll: 999, line }],
    madeFrom: [],
  });

  base.amount = 0;
  line.amount = 0;

  expect(lines).toStrictEqual([
    { stat: 'fight/damage', amount: 2000 },
    { stat: 'fight/life', amount: 10_000 },
  ]);
});

test('it returns no lines for an item with no base stats or affixes', () => {
  expect(
    readItemLines({
      id: '1',
      base: 'blade',
      class: 'sword',
      rarity: 'magic',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    }),
  ).toStrictEqual([]);
});
