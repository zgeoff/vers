import { expect, test } from 'bun:test';
import { pickHoldStart } from './pick-hold-start';

test.each([
  { name: 'none for an avatar that was never held', held: null, last: [null, null], start: null },
  { name: 'the hold that goes on', held: 700, last: [null, null], start: 700 },
  { name: 'the last hold once it has ended', held: null, last: [500, 900], start: 500 },
  { name: 'the first of two holds within three days', held: 1000, last: [500, 900], start: 500 },
  {
    name: 'a hold that began three days after the last one',
    held: 259_200_900,
    last: [500, 900],
    start: 259_200_900,
  },
])('it picks $name', (row) => {
  const [startedAtMs = null, endedAtMs = null] = row.last;

  const start = pickHoldStart({
    held_at_ms: row.held,
    hold_started_at_ms: startedAtMs,
    hold_ended_at_ms: endedAtMs,
  });

  expect(start).toBe(row.start);
});
