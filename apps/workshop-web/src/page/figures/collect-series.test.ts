import { expect, test } from 'bun:test';
import { collectSeries } from './collect-series';

test('it lines up every figure, and each source of damage that any answer has', () => {
  const amount = { value: 1, margin: 0 };

  const scalars = {
    wonPercent: amount,
    secondsToWin: amount,
    lifeLeftPercent: amount,
    xpPerHour: { value: -5, margin: 2 },
    dropsPerHour: amount,
  };

  const series = collectSeries([
    {
      ...scalars,
      damagePerFight: [{ by: 'wolf', from: 'weapon', points: { value: 9, margin: 1 } }],
    },
    {
      ...scalars,
      damagePerFight: [{ by: 'avatar', from: 'fire', points: { value: 4, margin: 1 } }],
    },
  ]);

  const missing = { value: null, reason: 'No such damage' };

  expect(series).toStrictEqual([
    { key: 'wonPercent', label: 'Fights won', unit: '%', digits: 1, estimates: [amount, amount] },
    {
      key: 'secondsToWin',
      label: 'Time to win',
      unit: ' s',
      digits: 2,
      estimates: [amount, amount],
    },
    {
      key: 'lifeLeftPercent',
      label: 'Life left after a win',
      unit: '%',
      digits: 1,
      estimates: [amount, amount],
    },
    {
      key: 'xpPerHour',
      label: 'XP an hour',
      unit: '',
      digits: 0,
      estimates: [
        { value: -5, margin: 2 },
        { value: -5, margin: 2 },
      ],
    },
    {
      key: 'dropsPerHour',
      label: 'Drops an hour',
      unit: '',
      digits: 0,
      estimates: [amount, amount],
    },
    {
      key: 'damagePerFight["wolf","weapon"]',
      label: 'Damage a fight: wolf, weapon',
      unit: '',
      digits: 1,
      estimates: [{ value: 9, margin: 1 }, missing],
    },
    {
      key: 'damagePerFight["avatar","fire"]',
      label: 'Damage a fight: avatar, fire',
      unit: '',
      digits: 1,
      estimates: [missing, { value: 4, margin: 1 }],
    },
  ]);
});
