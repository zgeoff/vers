import { expect, test } from 'bun:test';
import { checkWalls } from './check-walls';

test('it refuses planted violations of each inventory check', () => {
  const faults = checkWalls({
    expected: { 'list.ts': 'fresh' },
    actual: { 'list.ts': 'old' },
    features: [
      { name: 'guild-and-market', exports: 2, figures: ['quest/kills'], stats: [], area: 'solo' },
    ],
    retired: [],
    screens: ['missing'],
    groups: [],
    dependencies: ['left-pad'],
    outside: [],
    missing: [],
    types: { 'item/Item.new?': 'number' },
    recorded: {},
    inputs: ['deliver.bad'],
    tables: ['x'],
    offline: ['sixth'],
    adapters: [],
  });

  expect(
    [...new Set(faults.map((fault) => fault.check))].toSorted((left, right) => left - right),
  ).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8, 13]);
});
