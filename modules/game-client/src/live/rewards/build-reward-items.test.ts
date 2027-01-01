import { expect, test } from 'bun:test';
import { buildMockItem } from '../../test-utils/build-mock-item';
import { buildRewardItems } from './build-reward-items';

test('it words each item with what it adds, and each counted thing by how many', () => {
  const items = buildRewardItems(
    {
      items: [
        buildMockItem({
          id: 'sword',
          rarity: 'magic',
          affixes: [
            {
              affix: 'sharp',
              group: 'damage',
              roll: 500,
              line: { stat: 'fight/damage', amount: 3000 },
            },
          ],
        }),
      ],
      counts: [{ name: 'wolf-claw', amount: 2 }],
    },
    {
      titles: [
        { kind: 'rarity', name: 'magic', title: 'Magic' },
        { kind: 'base', name: 'rusty-sword', title: 'Rusty sword' },
        { kind: 'affix', name: 'sharp', title: 'Sharp' },
      ],
      stats: [{ stat: 'fight/damage', title: 'damage', unit: 'points' }],
    },
  );

  expect(items).toStrictEqual([
    {
      id: 'sword',
      name: 'Magic Rusty sword',
      lines: [
        { id: 'base fight/damage', text: '+2 damage' },
        { id: 'sharp', text: 'Sharp: +3 damage' },
      ],
    },
    { id: 'wolf-claw', name: '2 × wolf-claw', lines: [] },
  ]);
});
