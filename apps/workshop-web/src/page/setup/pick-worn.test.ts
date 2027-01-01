import { expect, test } from 'bun:test';
import { pickWorn } from './pick-worn';

test('it keeps what the draft still holds, up to the most affixes that the item takes', () => {
  const shown = {
    activities: [],
    pools: [],
    slots: [
      {
        id: 'weapon',
        title: 'Weapon',
        items: [
          {
            name: 'sword',
            title: 'Sword',
            mostAffixes: 1,
            affixes: [
              { name: 'keen', title: 'Keen' },
              { name: 'sturdy', title: 'Sturdy' },
            ],
          },
        ],
      },
      { id: 'body-armour', title: 'Body armour', items: [] },
    ],
  };

  const worn = {
    weapon: { base: 'sword', affixes: ['gone', 'keen', 'sturdy'] },
    'body-armour': { base: 'vest', affixes: [] },
    ring: { base: 'band', affixes: [] },
  };

  expect(pickWorn(worn, shown)).toStrictEqual({ weapon: { base: 'sword', affixes: ['keen'] } });
});
