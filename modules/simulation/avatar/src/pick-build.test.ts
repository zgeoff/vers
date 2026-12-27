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
  'it matches the live level and life at %i XP and gives the fixed starter',
  (xp, level, amount) => {
    const build = pickBuild(buildStarterContent(), xp);

    expect(build).toStrictEqual({
      level,
      lines: [{ stat: 'fight/life', amount }],
      skills: [{ id: 'weapon', damageMilli: 15_000, attackMs: 1250 }],
    });
  },
);
