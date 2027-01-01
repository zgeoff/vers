import { expect, test } from 'bun:test';
import { buildEnemy } from './build-enemy';

test.each([
  { title: 'the numbers of the content at difficulty 1', difficulty: 1, growth: 50, scale: 1 },
  { title: 'half as much again for each point', difficulty: 3, growth: 50, scale: 2 },
  { title: 'the same at every difficulty with no growth', difficulty: 9, growth: 0, scale: 1 },
])('it gives an enemy $title', (row) => {
  const wolf = {
    id: 'wolf',
    name: 'Wolf',
    baseLevel: 1,
    baseLife: 40,
    baseXP: 10,
    lines: [{ stat: 'fight/damage', amount: 500 }],
    skills: [{ id: 'weapon', leastMilli: 2000, mostMilli: 4000, attackMs: 1500 }],
  } as const;

  expect(buildEnemy(wolf, row.difficulty, row.growth)).toStrictEqual({
    kind: 'wolf',
    level: 1,
    xp: 10 * row.scale,
    lines: [
      { stat: 'fight/life', amount: 40_000 * row.scale },
      { stat: 'fight/damage', amount: 500 },
    ],
    skills: [
      {
        id: 'weapon',
        leastMilli: 2000 * row.scale,
        mostMilli: 4000 * row.scale,
        attackMs: 1500,
      },
    ],
  });
});
