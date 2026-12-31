import { expect, test } from 'bun:test';
import { measureGoodFor } from './measure-good-for';

test.each([
  { name: 'the live version', replacedAtMs: null, nowMs: 900_000_000, expected: 259_200_000 },
  {
    name: 'a version replaced a second ago',
    replacedAtMs: 1000,
    nowMs: 2000,
    expected: 259_199_000,
  },
  { name: 'a version at the end of its days', replacedAtMs: 1000, nowMs: 259_201_000, expected: 0 },
])('it measures the time left for $name', (row) => {
  const hold = { held_at_ms: null, hold_ended_at_ms: null };

  expect(measureGoodFor(row.replacedAtMs, hold, row.nowMs)).toBe(row.expected);
});

test('it stops the days of a replaced version for a held avatar', () => {
  const hold = { held_at_ms: 500, hold_ended_at_ms: null };

  expect(measureGoodFor(1000, hold, 900_000_000)).toBe(259_200_000);
});

test.each([
  { name: 'after', holdEndedAtMs: 3000, replacedAtMs: 1000 },
  { name: 'before', holdEndedAtMs: 1000, replacedAtMs: 3000 },
])('it counts from the later moment when a hold ended $name the change', (row) => {
  const hold = { held_at_ms: null, hold_ended_at_ms: row.holdEndedAtMs };

  expect(measureGoodFor(row.replacedAtMs, hold, 4000)).toBe(259_199_000);
});
