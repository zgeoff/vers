import { expect, test } from 'bun:test';
import { runLimit } from './run-limit';

test('it reaches the call limit exactly with forty active effects', () => {
  expect(runLimit('calls')).toStrictEqual({ entries: 187_500, calls: 10_000_000, sequences: 2 });
});

test('it reaches the entry limit exactly without waking any effects', () => {
  expect(runLimit('entries')).toStrictEqual({ entries: 1_000_000, calls: 0, sequences: 2 });
});
