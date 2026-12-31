import { expect, test } from 'bun:test';
import { groupNumbers } from './group-numbers';

test('it groups the numbers by what they belong to, beside their live values', () => {
  const groups = groupNumbers(
    [
      { path: 'encounter.archetypes.wolf.baseLife', value: 20 },
      { path: 'encounter.archetypes.bear.baseLife', value: 60 },
      { path: 'encounter.archetypes.wolf.hit.damage', value: 3 },
    ],
    [{ path: 'encounter.archetypes.wolf.baseLife', value: 16 }],
    { text: '', isChangedOnly: false },
  );

  expect(groups).toStrictEqual([
    {
      name: 'Encounter › Archetypes › Wolf',
      rows: [
        { path: 'encounter.archetypes.wolf.baseLife', value: 20, label: 'Base life', live: 16 },
        {
          path: 'encounter.archetypes.wolf.hit.damage',
          value: 3,
          label: 'Hit › Damage',
          live: null,
        },
      ],
    },
    {
      name: 'Encounter › Archetypes › Bear',
      rows: [
        { path: 'encounter.archetypes.bear.baseLife', value: 60, label: 'Base life', live: null },
      ],
    },
  ]);
});

test('it keeps the numbers that hold every word of the search', () => {
  const groups = groupNumbers(
    [
      { path: 'encounter.archetypes.wolf.baseLife', value: 20 },
      { path: 'encounter.archetypes.wolf.speed', value: 5 },
      { path: 'encounter.archetypes.bear.baseLife', value: 60 },
    ],
    [],
    { text: 'LIFE wolf', isChangedOnly: false },
  );

  expect(groups).toStrictEqual([
    {
      name: 'Encounter › Archetypes › Wolf',
      rows: [
        { path: 'encounter.archetypes.wolf.baseLife', value: 20, label: 'Base life', live: null },
      ],
    },
  ]);
});

test('it keeps only the numbers that differ from the live ones when asked', () => {
  const groups = groupNumbers(
    [
      { path: 'encounter.archetypes.wolf.baseLife', value: 20 },
      { path: 'encounter.archetypes.wolf.speed', value: 5 },
    ],
    [
      { path: 'encounter.archetypes.wolf.baseLife', value: 16 },
      { path: 'encounter.archetypes.wolf.speed', value: 5 },
    ],
    { text: '', isChangedOnly: true },
  );

  expect(groups).toStrictEqual([
    {
      name: 'Encounter › Archetypes › Wolf',
      rows: [
        { path: 'encounter.archetypes.wolf.baseLife', value: 20, label: 'Base life', live: 16 },
      ],
    },
  ]);
});
