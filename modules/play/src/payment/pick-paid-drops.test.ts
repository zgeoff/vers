import { expect, test } from 'bun:test';
import type { Item } from '@vers/item';
import { readItemLines } from '@vers/item';
import { pickPaidDrops } from './pick-paid-drops';

test('it keeps stored lines and adds only counts with a current grant or no mark', () => {
  const item: Item = {
    id: 'old',
    base: 'retired',
    class: 'weapon',
    rarity: 'retired',
    slots: 2,
    madeFrom: [],
    baseLines: [{ stat: 'fight/damage', amount: 2000 }],
    affixes: [
      { affix: 'sturdy', group: 'life', roll: 858, line: { stat: 'fight/life', amount: 8730 } },
    ],
  };

  const mark = { name: 'hunt', grantID: 'now' };
  const claw = { kind: 'count', count: { name: 'claw', amount: 2 } } as const;

  const paid = pickPaidDrops(
    [
      { kind: 'item', item, needs: null },
      { ...claw, needs: null },
      { ...claw, needs: mark },
      { ...claw, needs: { ...mark, grantID: 'then' } },
      { ...claw, needs: { ...mark, name: 'other' } },
    ],
    { counts: [{ ...mark, amount: 1 }] },
  );

  expect(paid).toStrictEqual({ items: [item], counts: [{ name: 'claw', amount: 4 }] });

  expect(paid.items.map(readItemLines)).toStrictEqual([
    [
      { stat: 'fight/damage', amount: 2000 },
      { stat: 'fight/life', amount: 8730 },
    ],
  ]);
});
