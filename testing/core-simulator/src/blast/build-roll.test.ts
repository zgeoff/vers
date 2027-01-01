import { expect, test } from 'bun:test';
import { buildRoll } from './build-roll';

test('it rolls every number below the size, about equally often, from consecutive seeds', () => {
  const rolls = Array.from({ length: 6000 }, (_, seed) => buildRoll(seed)(6));
  const counts = [0, 1, 2, 3, 4, 5].map((side) => rolls.filter((roll) => roll === side).length);

  expect(rolls).toSatisfyAll((roll) => roll >= 0 && roll < 6);
  expect(Math.min(...counts)).toBeGreaterThan(850);
});
