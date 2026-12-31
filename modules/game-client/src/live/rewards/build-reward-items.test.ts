import { expect, test } from 'bun:test';
import { buildRewardItems } from './build-reward-items';

test('it lists each item by its rarity and base, and each counted thing by how many', () => {
  const items = buildRewardItems(
    {
      items: [
        {
          id: 'sword',
          base: 'rusty-sword',
          baseLines: [],
          class: 'weapon',
          rarity: 'magic',
          slots: 2,
          affixes: [
            {
              affix: 'sharp',
              group: 'damage',
              roll: 500,
              line: { stat: 'fight/damage', amount: 3000 },
            },
          ],
          madeFrom: [],
        },
      ],
      counts: [{ name: 'wolf-claw', amount: 2 }],
    },
    [
      { kind: 'rarity', name: 'magic', title: 'Magic' },
      { kind: 'base', name: 'rusty-sword', title: 'Rusty sword' },
    ],
  );

  expect(items).toStrictEqual([
    {
      id: 'sword',
      name: 'Magic Rusty sword',
      affixes: [{ id: 'sharp', text: 'sharp +3000' }],
    },
    { id: 'wolf-claw', name: '2 × wolf-claw', affixes: [] },
  ]);
});
