import { expect, test } from 'bun:test';
import { isPastDeadline } from './is-past-deadline';

test('it reports a deadline as past from its own millisecond', () => {
  expect(isPastDeadline(new Date(60_000), 60_000)).toBeTrue();
});

test('it reports a deadline in the future as not past', () => {
  expect(isPastDeadline(new Date(60_000), 59_999)).toBeFalse();
});
