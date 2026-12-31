import { expect, test } from 'bun:test';
import { pickBuild } from './index';
import { buildStarterContent } from './test-utils/build-starter-content';

test.each([
  [0, 1, 200_000],
  [99, 1, 200_000],
  [100, 2, 220_000],
  [120, 2, 220_000],
  [399, 2, 220_000],
  [400, 3, 240_000],
  [999_999_999_999, 100_000, 2_000_180_000],
  [1_000_000_000_000, 100_001, 2_000_200_000],
])(
  'it gives an avatar with no choices the life of its level at %i XP, the starting weapon and the first skill',
  (xp, level, amount) => {
    const build = pickBuild(buildStarterContent(), xp, {
      lines: { weapon: null, 'body-armour': null },
      skillID: null,
    });

    expect(build).toStrictEqual({
      level,
      lines: [
        { stat: 'fight/life', amount },
        { stat: 'fight/damage', amount: 1000 },
      ],
      skills: [{ id: 'weapon', damageMilli: 14_000, attackMs: 1250 }],
    });
  },
);

test('it takes the lines of the level, the weapon and the armour in order, with only the chosen skill', () => {
  const build = pickBuild(buildStarterContent(), 0, {
    lines: {
      'body-armour': [{ stat: 'fight/life', amount: 5000 }],
      weapon: [
        { stat: 'fight/damage', amount: 2000 },
        { stat: 'fight/damage', amount: 739 },
      ],
    },
    skillID: 'heavy-swing',
  });

  expect(build).toStrictEqual({
    level: 1,
    lines: [
      { stat: 'fight/life', amount: 200_000 },
      { stat: 'fight/damage', amount: 2000 },
      { stat: 'fight/damage', amount: 739 },
      { stat: 'fight/life', amount: 5000 },
    ],
    skills: [{ id: 'heavy-swing', damageMilli: 30_000, attackMs: 2500 }],
  });
});

test('it keeps the starting weapon beside armour, and none beside a weapon with no lines', () => {
  const content = buildStarterContent();

  const builds = [
    pickBuild(content, 0, {
      lines: { weapon: null, 'body-armour': [{ stat: 'fight/life', amount: 5000 }] },
      skillID: null,
    }),
    pickBuild(content, 0, { lines: { weapon: [], 'body-armour': null }, skillID: null }),
  ];

  expect(builds.map((build) => build.lines)).toStrictEqual([
    [
      { stat: 'fight/life', amount: 200_000 },
      { stat: 'fight/damage', amount: 1000 },
      { stat: 'fight/life', amount: 5000 },
    ],
    [{ stat: 'fight/life', amount: 200_000 }],
  ]);
});

test('it falls back to the first skill once the content drops the chosen one', () => {
  const build = pickBuild(buildStarterContent(), 0, {
    lines: { weapon: null, 'body-armour': null },
    skillID: 'retired',
  });

  expect(build.skills).toStrictEqual([{ id: 'weapon', damageMilli: 14_000, attackMs: 1250 }]);
});
