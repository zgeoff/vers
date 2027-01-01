import { expect, test } from 'bun:test';
import { pickPlayEnd } from './pick-play-end';

test('it ends the play where a fight of the longest length would pass a day undelivered', () => {
  const end = pickPlayEnd(
    { timeLeftMs: 0, undeliveredMs: 3_600_000 },
    { playedUntilMs: 10_000_000, lengthMs: 600_000 },
  );

  expect(end).toBe(10_000_000 + 86_400_000 - 3_600_000 - 600_000);
});

test('it knows no end for an account with no limit', () => {
  const end = pickPlayEnd(
    { timeLeftMs: null, undeliveredMs: 3_600_000 },
    { playedUntilMs: 10_000_000, lengthMs: 600_000 },
  );

  expect(end).toBeNull();
});
