import { expect, test } from 'bun:test';
import { checkWalls } from './check-walls';

test('it refuses planted violations of each inventory check', () => {
  const faults = checkWalls({
    features: [
      { name: 'guild-and-market', exports: 2, figures: ['quest/kills'], stats: [], area: 'solo' },
    ],
    retired: [],
    inputs: ['deliver.bad'],
    tables: ['x'],
  });

  expect(
    [...new Set(faults.map((fault) => fault.check))].toSorted((left, right) => left - right),
  ).toStrictEqual([2, 6, 7]);
});
