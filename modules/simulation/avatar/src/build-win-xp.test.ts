import { expect, test } from 'bun:test';
import { buildWinXP } from './build-win-xp';

test.each([
  [0, 0, 0, 25],
  [120, 170, 1, 195],
  [100, 3, 2, 53],
  [400, 31, 100, 2531],
  [999_999_999_975, 0, 1, 25],
  [999_999_999_980, 10, 1, 20],
  [1_000_000_000_000, 10, 1, 0],
])(
  'it pays kills and the live win bonus up to the XP limit (%i XP, %i kill XP, difficulty %i)',
  (xp, killXP, difficulty, change) => {
    expect(buildWinXP(xp, killXP, difficulty)).toBe(change);
  },
);

test.each([
  [-1, 1],
  [1_000_000_000_001, 0],
  [1, -1],
  [1, 0.5],
])('it rejects invalid XP (%p, %p)', (xp, killXP) => {
  expect(() => buildWinXP(xp, killXP, 1)).toThrow();
});

test.each([-1, 1.5, Infinity])('it rejects invalid difficulty %p', (difficulty) => {
  expect(() => buildWinXP(0, 0, difficulty)).toThrow();
});
