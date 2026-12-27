import { expect, test } from 'bun:test';
import { getDifficulty } from './get-difficulty';

test.each([
  ['0_0', 1],
  ['1_0', 1],
  ['2_-3', 3],
  ['-5_-7', 12],
  ['1_100', 100],
] as const)('it uses the raised map difficulty of %s', (nodeID, difficulty) => {
  expect(getDifficulty(nodeID)).toBe(difficulty);
});
