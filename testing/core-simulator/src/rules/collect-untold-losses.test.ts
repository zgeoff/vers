import { expect, test } from 'bun:test';
import { collectUntoldLosses } from './collect-untold-losses';
import type { LossRecord } from './collect-untold-losses';

function setupTest() {
  const save = {
    avatarID: 'a',
    closeID: 'c',
    device: 'laptop',
    historyID: 'h',
    isOpen: false,
    playedMs: 300,
  };

  const notice = {
    device: 'laptop',
    id: 'h',
    reason: 'taken-over',
    lost: { fights: 1, playedMs: 300 },
  };

  const told: LossRecord = {
    saves: [save],
    settled: [],
    notices: [notice],
    signIns: ['laptop', 'phone'],
    historyID: 'later',
    signedAway: [],
  };

  return { told, save, notice };
}

test('it allows play that a takeover ended, once the old device says how much', () => {
  const ctx = setupTest();

  expect(collectUntoldLosses(ctx.told)).toStrictEqual([]);
});

test('it allows play that the player signed away, with no notice', () => {
  const ctx = setupTest();

  expect(collectUntoldLosses({ ...ctx.told, notices: [], signedAway: ['c'] })).toStrictEqual([]);
});

test('it finds unpaid play that no notice names', () => {
  const ctx = setupTest();

  expect(collectUntoldLosses({ ...ctx.told, notices: [] })).toStrictEqual(['a/c']);
});

test('it finds a takeover notice when no other device signed in', () => {
  const ctx = setupTest();

  expect(collectUntoldLosses({ ...ctx.told, signIns: ['laptop'] })).toStrictEqual([
    'a/c',
    'laptop h says taken-over with no other device',
  ]);
});

test('it finds a takeover notice for play that no later sign-in ended', () => {
  const ctx = setupTest();
  const record = { ...ctx.told, signIns: ['laptop', 'phone', 'laptop'], historyID: 'h' };

  expect(collectUntoldLosses(record)).toStrictEqual([
    'a/c',
    'laptop h says taken-over and still holds the account',
  ]);
});

test('it finds play that the game refused, though the device says so', () => {
  const ctx = setupTest();
  const record = { ...ctx.told, notices: [{ ...ctx.notice, reason: 'version-expired' }] };

  expect(collectUntoldLosses(record)).toStrictEqual(['a/c', 'laptop h says version-expired']);
});

test.each([
  { lost: { fights: 2, playedMs: 300 }, fault: 'laptop h says 2 fights of 1' },
  { lost: null, fault: 'laptop h says 0 fights of 1' },
  { lost: { fights: 1, playedMs: 299 }, fault: 'laptop h says 299 ms of 300' },
])('it finds a notice with a wrong amount: $fault', (row) => {
  const ctx = setupTest();
  const record = { ...ctx.told, notices: [{ ...ctx.notice, lost: row.lost }] };

  expect(collectUntoldLosses(record)).toStrictEqual(['a/c', row.fault]);
});

test('it takes more time than was saved for a fight that was still open', () => {
  const ctx = setupTest();

  const record = {
    ...ctx.told,
    saves: [{ ...ctx.save, isOpen: true, playedMs: 0 }],
  };

  expect(collectUntoldLosses(record)).toStrictEqual([]);
});
