import { expect, test } from 'bun:test';
import { formatLine } from './format-line';

test.each([
  { title: 'whole points', stat: 'fight/damage', amount: 2000, text: '+2 damage' },
  { title: 'the nearest point', stat: 'fight/damage', amount: 1600, text: '+2 damage' },
  { title: 'a part of a point as one', stat: 'fight/damage', amount: 300, text: '+1 damage' },
  { title: 'nothing as nothing', stat: 'fight/damage', amount: 0, text: '+0 damage' },
  { title: 'a loss', stat: 'fight/damage', amount: -3000, text: '-3 damage' },
  { title: 'a chance in percent', stat: 'bleed', amount: 67_000, text: '+7% chance to bleed' },
  {
    title: 'a chance just short of certain',
    stat: 'bleed',
    amount: 996_000,
    text: '+99% chance to bleed',
  },
  { title: 'a stat with no title', stat: 'fight/luck', amount: 4000, text: '+4 fight/luck' },
])('it words $title', (row) => {
  const text = formatLine({ stat: row.stat, amount: row.amount }, [
    { stat: 'fight/damage', title: 'damage', unit: 'points' },
    { stat: 'bleed', title: 'chance to bleed', unit: 'chance' },
  ]);

  expect(text).toBe(row.text);
});
