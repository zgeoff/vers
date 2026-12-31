import { expect, test } from 'bun:test';
import { writeYes } from './write-yes';

test('it writes all six parts in one order, whatever order they came in', () => {
  const text = writeYes({
    untilMs: 300_001,
    moves: [{ kind: 'release', holdID: 'shop-12' }],
    key: 'one',
    feature: 'shop',
    by: 'sage',
    accountID: 'ada',
  });

  expect(text).toBe(
    '{"accountID":"ada","by":"sage","feature":"shop","key":"one","moves":[{"holdID":"shop-12","kind":"release"}],"untilMs":300001}',
  );
});
