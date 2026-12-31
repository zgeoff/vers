import { expect, test } from 'bun:test';
import { maskTimeLeft } from './mask-time-left';

test('it hides the time left at any depth, and keeps the rest', () => {
  const answer = { kind: 'taken', news: { timeLeftMs: 60_007, isHeld: false } };

  expect(maskTimeLeft(answer)).toStrictEqual({
    kind: 'taken',
    news: { timeLeftMs: 'number', isHeld: false },
  });
});

test('it tells an account with no limit from one with time left', () => {
  expect(maskTimeLeft({ timeLeftMs: null })).toStrictEqual({ timeLeftMs: 'object' });
});
