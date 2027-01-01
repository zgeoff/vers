import { expect, test } from 'bun:test';
import { countRemovals } from './count-removals';

test('it counts each removal of a name, and keeps the other names', () => {
  expect(countRemovals({ shop: 1, badge: 2 }, ['shop', 'counter'])).toStrictEqual({
    badge: 2,
    counter: 1,
    shop: 2,
  });
});
