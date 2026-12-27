import { expect, test } from 'bun:test';
import { createCore, pickLevel } from './index';

test.each([
  [0, 1],
  [99, 1],
  [100, 2],
  [101, 2],
  [399, 2],
  [400, 3],
  [899, 3],
  [900, 4],
  [999_980_000_099, 99_999],
  [999_980_000_100, 100_000],
  [999_999_999_999, 100_000],
  [1_000_000_000_000, 100_001],
])('it matches the live level at %i XP', (xp, level) => {
  expect(pickLevel({ ...createCore(), xp })).toBe(level);
});

test.each([-1, 0.5, NaN, Infinity, 1_000_000_000_001])('it rejects %p XP', (xp) => {
  expect(() => pickLevel({ ...createCore(), xp })).toThrow();
});
