import { expect, test } from 'bun:test';
import { findStartTime } from './find-start-time';

// The reply came at 100 s with a minute left, and a fight with its cost takes at most 30 minutes.
test.each([
  {
    name: 'goes on from where play ended for a repeat',
    start: { nowMs: 700_000, fromMs: 650_000, usedMs: 500_000, isRepeat: true },
    expected: 650_000,
  },
  {
    name: 'skips to the last day for a repeat after three days away',
    start: { nowMs: 259_300_000, fromMs: 100_000, usedMs: 0, isRepeat: true },
    expected: 172_900_000,
  },
  {
    name: 'finds no time for a repeat when the last day is used up',
    start: { nowMs: 259_300_000, fromMs: 84_800_000, usedMs: 84_700_000, isRepeat: true },
    expected: null,
  },
  {
    name: 'lets a repeat go on while a whole fight still fits in the day',
    start: { nowMs: 259_300_000, fromMs: 84_700_000, usedMs: 84_600_000, isRepeat: true },
    expected: 257_500_000,
  },
  {
    name: 'starts a tap from now',
    start: { nowMs: 700_000, fromMs: 700_000, usedMs: 0, isRepeat: false },
    expected: 700_000,
  },
  {
    name: 'finds no time for a tap when more is used than the account covers',
    start: { nowMs: 100_000, fromMs: 100_000, usedMs: 60_001, isRepeat: false },
    expected: null,
  },
])('it $name', (row) => {
  const covered = { timeLeftMs: 60_000, repliedAtMs: 100_000 };
  const from = findStartTime(covered, { ...row.start, lengthMs: 1_800_000 });

  expect(from).toBe(row.expected);
});
