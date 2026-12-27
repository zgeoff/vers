import { expect, test } from 'bun:test';
import { buildDefeatXP } from './build-defeat-xp';

test.each([
  [0, 0, 0],
  [4, 0, 0],
  [5, 0, -1],
  [95, 4, -6],
  [95, 5, 5],
  [95, 9, 9],
  [95, 10, 9],
  [120, 0, -2],
  [120, 170, 151],
  [390, 25, 23],
  [0, 915, 913],
  [999_999_999_995, 10, 5],
  [999_999_999_999, 0, -1_999_990],
  [999_999_999_999, 1, 1],
  [999_999_999_999, 25, 1],
  [1_000_000_000_000, 10, 0],
])('it applies the defeat loss after kills (%i starting XP, %i kill XP)', (xp, killXP, change) => {
  expect(buildDefeatXP(xp, killXP)).toBe(change);
});

test.each([
  [-1, 1],
  [1_000_000_000_001, 0],
  [1, -1],
  [1, 0.5],
])('it rejects invalid XP (%p, %p)', (xp, killXP) => {
  expect(() => buildDefeatXP(xp, killXP)).toThrow();
});
