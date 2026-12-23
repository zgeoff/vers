import { expect, test } from 'bun:test';
import { collectRestAwayViolations } from './collect-rest-away-violations';
import type { RunningFight } from './types';

function setupTest() {
  const running: RunningFight = {
    atMs: 0,
    device: 'laptop',
    keptPlayMs: 0,
    lostFights: 0,
    reopenings: 0,
  };

  return { running };
}

test('it owes nothing for a fight that a loss ended', () => {
  const ctx = setupTest();

  const violations = collectRestAwayViolations(ctx.running, {
    atMs: 600_000,
    isFighting: false,
    isRetryOn: false,
    keptPlayMs: 10_000,
    lostFights: 1,
  });

  expect(violations).toStrictEqual([]);
});

test('it reports a fight that is gone at a reopen with no loss to end it', () => {
  const ctx = setupTest();

  const violations = collectRestAwayViolations(ctx.running, {
    atMs: 600_000,
    isFighting: false,
    isRetryOn: false,
    keptPlayMs: 10_000,
    lostFights: 0,
  });

  expect(violations).toStrictEqual(['600 s passed in a running fight and only 10 s was played']);
});

test('it still owes the time after a loss when auto-retry is on', () => {
  const ctx = setupTest();

  const violations = collectRestAwayViolations(ctx.running, {
    atMs: 600_000,
    isFighting: false,
    isRetryOn: true,
    keptPlayMs: 10_000,
    lostFights: 1,
  });

  expect(violations).toStrictEqual(['600 s passed in a running fight and only 10 s was played']);
});
