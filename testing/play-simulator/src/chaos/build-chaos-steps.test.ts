import { expect, test } from 'bun:test';
import { buildChaosSteps } from './build-chaos-steps';

test('it builds the same steps from the same seed', () => {
  expect(buildChaosSteps(41)).toStrictEqual(buildChaosSteps(41));
});

test('it builds different steps from another seed', () => {
  expect(buildChaosSteps(41)).not.toStrictEqual(buildChaosSteps(42));
});
