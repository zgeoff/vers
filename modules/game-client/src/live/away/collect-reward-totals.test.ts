import { expect, test } from 'bun:test';
import { collectRewardTotals } from './collect-reward-totals';

test('it adds up each counted thing over all the fights', () => {
  const totals = collectRewardTotals([
    { entryID: 'a', xp: 5, items: [], counts: [{ name: 'gold', amount: 7 }] },
    {
      entryID: 'b',
      xp: 5,
      items: [],
      counts: [
        { name: 'gold', amount: 3 },
        { name: 'dust', amount: 1 },
      ],
    },
  ]);

  expect(totals).toStrictEqual({
    items: [],
    counts: [
      { name: 'gold', amount: 10 },
      { name: 'dust', amount: 1 },
    ],
  });
});
