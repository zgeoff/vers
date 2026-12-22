import { expect, test } from 'bun:test';
import { collectAwayViolations } from './collect-away-violations';

test('it accepts a catch-up that covers the time away but for the attempt it could not finish', () => {
  const violations = collectAwayViolations(
    { atMs: 0, device: 'laptop', keptPlayMs: 20_000, lostFights: 0, reopenings: 1 },
    { atMs: 600_000, keptPlayMs: 530_000 },
  );

  expect(violations).toStrictEqual([]);
});

test('it reports time away that earned nothing', () => {
  const violations = collectAwayViolations(
    { atMs: 0, device: 'laptop', keptPlayMs: 20_000, lostFights: 0, reopenings: 1 },
    { atMs: 600_000, keptPlayMs: 20_000 },
  );

  expect(violations).toStrictEqual(['600 s passed in a running fight and only 0 s was played']);
});

test('it owes no more than a day of play for a longer time away', () => {
  const violations = collectAwayViolations(
    { atMs: 0, device: 'laptop', keptPlayMs: 0, lostFights: 0, reopenings: 1 },
    { atMs: 7 * 24 * 60 * 60_000, keptPlayMs: 24 * 60 * 60_000 - 60_000 },
  );

  expect(violations).toStrictEqual([]);
});
