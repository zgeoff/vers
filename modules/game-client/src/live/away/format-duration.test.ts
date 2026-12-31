import { expect, test } from 'bun:test';
import { formatDuration } from './format-duration';

test.each([
  { durationMs: 1000, text: '1 min' },
  { durationMs: 59 * 60_000, text: '59 min' },
  { durationMs: 2 * 3_600_000, text: '2 h' },
  { durationMs: 3_600_000 + 5 * 60_000, text: '1 h 5 min' },
])('it writes $durationMs ms as $text', (input) => {
  expect(formatDuration(input.durationMs)).toBe(input.text);
});
