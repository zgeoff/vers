import { expect, test } from 'bun:test';
import { pickStepTime } from './pick-step-time';

test.each([
  ['back' as const, 0, null],
  ['forward' as const, 0, 3],
  ['back' as const, 4, 3],
  ['back' as const, 3, 0],
  ['forward' as const, 3, 5],
  ['forward' as const, 5, null],
])('it steps %s from %p to %p', (direction, atSeconds, time) => {
  expect(pickStepTime([0, 3, 3, 5], atSeconds, direction)).toBe(time);
});
