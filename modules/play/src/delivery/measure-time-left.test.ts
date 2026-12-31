import { expect, test } from 'bun:test';
import { measureTimeLeft } from './measure-time-left';

test.each([
  { name: 'one minute for an account that is new', left: null, passed: 0, expected: 60_000 },
  { name: 'the time that has passed since', left: 5000, passed: 7000, expected: 12_000 },
  { name: 'no more than the limit', left: 5000, passed: 90_000_000, expected: 86_400_000 },
  { name: 'all of it when the clock goes back', left: 5000, passed: -7000, expected: 5000 },
])('it gives $name', (row) => {
  const meter = { time_left_ms: row.left, time_left_at_ms: 100_000, time_rate: 1 };
  const left = measureTimeLeft(meter, 86_400_000, 100_000 + row.passed);

  expect(left).toBe(row.expected);
});

test('it fills at the rate of the account', () => {
  const meter = { time_left_ms: 0, time_left_at_ms: 100_000, time_rate: 20 };
  const left = measureTimeLeft(meter, 86_400_000, 101_000);

  expect(left).toBe(20_000);
});

test('it gives one minute to an account that no device has taken', () => {
  const left = measureTimeLeft(undefined, 86_400_000, 100_000);

  expect(left).toBe(60_000);
});

test('it gives no limit when the game has none', () => {
  const meter = { time_left_ms: 5000, time_left_at_ms: 100_000, time_rate: 1 };
  const left = measureTimeLeft(meter, null, 100_000);

  expect(left).toBeNull();
});
