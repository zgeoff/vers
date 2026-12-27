import { expect, test } from 'bun:test';
import { readItemLines } from './read-item-lines';

test.each([
  [0, 1000],
  [858, 8730],
  [999, 10_000],
])('it keeps base and affix order at roll %d', (roll, amount) => {
  expect(
    readItemLines(
      {
        id: '1',
        base: 'blade',
        class: 'sword',
        madeFrom: [],
        affixes: [
          { affix: 'gone', roll: 0 },
          { affix: 'sturdy', roll },
        ],
      },
      {
        bases: [
          {
            name: 'blade',
            title: 'Sword',
            class: 'sword',
            slots: 2,
            lines: [{ stat: 'fight/damage', amount: 2000 }],
          },
        ],
        crafts: [],
        affixes: [
          {
            name: 'sturdy',
            fits: ['sword'],
            line: { stat: 'fight/life', least: 1000, most: 10_000 },
          },
        ],
      },
    ),
  ).toStrictEqual([
    { stat: 'fight/damage', amount: 2000 },
    { stat: 'fight/life', amount },
  ]);
});

test('it skips missing content', () => {
  expect(
    readItemLines(
      { id: '1', base: 'gone', class: 'sword', madeFrom: [], affixes: [] },
      { bases: [], affixes: [], crafts: [] },
    ),
  ).toStrictEqual([]);
});
