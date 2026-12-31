import { expect, test } from 'bun:test';
import { buildStartRange } from './build-start-range';

test.each([
  [100, 50, 200],
  [15, 7, 30],
  [0, 0, 10],
  [1, 0, 10],
  [-100, -200, -50],
])('it starts the range of %p at %p to %p', (value, from, to) => {
  expect(buildStartRange('wolf.life', value)).toStrictEqual({
    path: 'wolf.life',
    from,
    to,
    steps: 7,
  });
});
