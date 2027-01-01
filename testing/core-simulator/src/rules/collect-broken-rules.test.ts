import { expect, test } from 'bun:test';
import { collectBrokenRules } from './collect-broken-rules';
import type { Observations } from './collect-broken-rules';

function setupTest() {
  const fight = { avatarID: 'a', closeID: 'c' };
  const award = { ...fight, xp: 0, clear: null, items: [], reportID: 'r' };
  const save = { ...fight, device: 'laptop', historyID: 'h', isOpen: false, playedMs: 300 };

  const paid: Observations = {
    saves: [save],
    closes: [award],
    settled: [fight],
    xp: [{ ...fight, amount: 0 }],
    clears: [{ ...fight, place: null }],
    mints: [{ ...fight, items: [] }],
    reports: [{ ...fight, reportID: 'r' }],
    batches: [],
    accepted: [],
    notices: [],
    signIns: ['laptop'],
    historyID: null,
    signedAway: [],
    pending: [],
  };

  return { paid, fight, save };
}

test('it counts a zero gain and empty mint once through repeated saves', () => {
  const paid = setupTest().paid;
  const record = { ...paid, saves: [...paid.saves, ...paid.saves] };

  expect(collectBrokenRules(record, 'at-rest')).toStrictEqual([]);
});

test('it detects a second zero gain even when total XP stays unchanged', () => {
  const paid = setupTest().paid;
  const record = { ...paid, xp: [...paid.xp, ...paid.xp] };

  expect(collectBrokenRules(record, 'now')).toContainEqual({
    rule: 'fight-paid-twice',
    detail: 'a/c xp',
  });
});

test('it detects a missing empty mint before recovery', () => {
  const paid = setupTest().paid;

  expect(collectBrokenRules({ ...paid, mints: [] }, 'now')).toStrictEqual([
    { rule: 'fight-half-paid', detail: 'a/c mints' },
  ]);
});

test('it detects an item with two owners in an intermediate batch', () => {
  const paid = setupTest().paid;
  const item = { itemID: 'i', owner: 'a' };
  const snapshot = { items: [item], counts: [] };
  const batch = { before: snapshot, after: snapshot, moves: [], consents: [] };

  const record = {
    ...paid,
    batches: [{ ...batch, after: { ...snapshot, items: [item, { ...item, owner: 'b' }] } }, batch],
  };

  expect(collectBrokenRules(record, 'now')).toStrictEqual([
    { rule: 'goods-wrong', detail: 'batch 1 item i' },
  ]);
});

test('it checks the history at acceptance before a reply can be lost', () => {
  const paid = setupTest().paid;
  const record = { ...paid, accepted: [{ linkID: 'l', history: 'old', live: 'new' }] };

  expect(collectBrokenRules(record, 'now')).toStrictEqual([
    { rule: 'landed-on-ended-history', detail: 'l' },
  ]);
});

test('it rejects a notice for honest saved play even with the right duration', () => {
  const ctx = setupTest();
  const paid = ctx.paid;

  const record = {
    ...paid,
    saves: [{ ...ctx.save, closeID: 'missing' }],
    notices: [
      {
        device: 'laptop',
        id: 'h',
        reason: 'taken-over',
        lost: { fights: 1, playedMs: 300 },
      },
    ],
  };

  expect(collectBrokenRules(record, 'at-rest')).toContainEqual({
    rule: 'loss-untold',
    detail: 'a/missing',
  });
});

test('it flags a held proof only after recovery', () => {
  const paid = setupTest().paid;
  const record = { ...paid, pending: ['held a'] };

  expect(collectBrokenRules(record, 'now')).toStrictEqual([]);

  expect(collectBrokenRules(record, 'at-rest')).toStrictEqual([
    { rule: 'stuck', detail: 'held a' },
  ]);
});
