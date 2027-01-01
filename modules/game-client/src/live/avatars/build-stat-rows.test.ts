import { expect, test } from 'bun:test';
import { buildStatRows } from './build-stat-rows';

test('it sets the next fight beside the running one, and rounds life up', () => {
  const rows = buildStatRows(
    {
      lines: [
        { stat: 'fight/life', amount: 200_000 },
        { stat: 'fight/life', amount: 1200 },
        { stat: 'fight/damage', amount: 2000 },
        { stat: 'bleed', amount: 50_000 },
      ],
      skills: [{ damageMilli: 14_000, attackMs: 1250 }],
    },
    {
      lines: [
        { stat: 'fight/life', amount: 200_000 },
        { stat: 'fight/damage', amount: 1000 },
      ],
      skills: [{ damageMilli: 30_000, attackMs: 2500 }],
    },
    [
      { stat: 'fight/damage', title: 'damage', unit: 'points' },
      { stat: 'fight/life', title: 'health', unit: 'points' },
      { stat: 'bleed', title: 'chance to bleed', unit: 'chance' },
    ],
  );

  expect(rows).toStrictEqual([
    { label: 'Health', next: '202', running: '200' },
    { label: 'Damage', next: '16', running: '31' },
    { label: 'Attack time', next: '1.25 s', running: '2.5 s' },
    { label: 'Chance to bleed', next: '5%', running: '0%' },
  ]);
});

test('it gives the next fight alone while none runs', () => {
  const rows = buildStatRows(
    {
      lines: [{ stat: 'fight/life', amount: 200_000 }],
      skills: [{ damageMilli: 14_000, attackMs: 1250 }],
    },
    null,
    [],
  );

  expect(rows.map((row) => row.running)).toStrictEqual([null, null, null]);
});
