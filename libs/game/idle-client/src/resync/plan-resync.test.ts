import { expect, test } from 'bun:test';
import { OFFLINE_PROGRESS_CAP_MS } from '@vers/contract-activity';
import { createMockActivityData } from '@vers/contract-activity/test-utils';
import { createMockLatestActivityProgress } from '../test-utils/factories/create-mock-latest-activity-progress';
import { planResync } from './plan-resync';

test('it rebases from the stop index when the activity is capped', () => {
  const activity = createMockActivityData({ appendedHead: 7, status: 'capped' });
  const progress = createMockLatestActivityProgress({ activity, appendedHead: 7 });

  expect(planResync({ mayWrite: true, progress })).toStrictEqual({
    context: {
      activityID: activity.id,
      appendedHead: 7,
      avatarID: activity.avatarID,
      lastHash: activity.lastHash,
      scopeID: activity.scopeID,
      startChainIndex: activity.startChainIndex,
    },
    kind: 'rebase',
  });
});

test('it plans nothing for a stopped activity', () => {
  const activity = createMockActivityData({ status: 'stopped' });

  expect(
    planResync({ mayWrite: true, progress: createMockLatestActivityProgress({ activity }) }),
  ).toStrictEqual({
    kind: 'none',
  });
});

test('it resolves active-elsewhere for an active activity this session may not write', () => {
  const activity = createMockActivityData({ status: 'active' });

  expect(
    planResync({ mayWrite: false, progress: createMockLatestActivityProgress({ activity }) }),
  ).toStrictEqual({ activityID: activity.id, kind: 'active-elsewhere' });
});

test('it still rebases a capped activity when this session may not write', () => {
  const activity = createMockActivityData({ appendedHead: 3, status: 'capped' });
  const progress = createMockLatestActivityProgress({ activity, appendedHead: 3 });

  expect(planResync({ mayWrite: false, progress }).kind).toBe('rebase');
});

test('it attaches live when the gap is not worth simulating', () => {
  const serverTime = new Date('2026-07-14T12:00:00Z');

  const activity = createMockActivityData({
    appendedAt: new Date(serverTime.getTime() - 4000),
  });

  const plan = planResync({
    mayWrite: true,
    progress: createMockLatestActivityProgress({ activity, serverTime }),
  });

  expect(plan.kind).toBe('attach-live');
});

test('it fast-forwards the offline gap measured from the last append', () => {
  const serverTime = new Date('2026-07-14T12:00:00Z');

  const activity = createMockActivityData({
    appendedAt: new Date(serverTime.getTime() - 7_200_000),
  });

  const plan = planResync({
    mayWrite: true,
    progress: createMockLatestActivityProgress({ activity, serverTime }),
  });

  expect(plan).toMatchObject({ budgetMs: 7_200_000, kind: 'fast-forward' });
});

test('it measures the gap from the start when nothing was appended', () => {
  const serverTime = new Date('2026-07-14T12:00:00Z');

  const activity = createMockActivityData({
    appendedAt: null,
    startedAt: new Date(serverTime.getTime() - 60_000),
  });

  const plan = planResync({
    mayWrite: true,
    progress: createMockLatestActivityProgress({ activity, serverTime }),
  });

  expect(plan).toMatchObject({ budgetMs: 60_000, kind: 'fast-forward' });
});

test('it never budgets past the cap', () => {
  const serverTime = new Date('2026-07-14T12:00:00Z');

  const activity = createMockActivityData({
    appendedAt: new Date(serverTime.getTime() - 3 * OFFLINE_PROGRESS_CAP_MS),
  });

  const plan = planResync({
    mayWrite: true,
    progress: createMockLatestActivityProgress({ activity, serverTime }),
  });

  expect(plan).toMatchObject({ budgetMs: OFFLINE_PROGRESS_CAP_MS, kind: 'fast-forward' });
});

test('it honours an injected cap', () => {
  const serverTime = new Date('2026-07-14T12:00:00Z');

  const activity = createMockActivityData({
    appendedAt: new Date(serverTime.getTime() - 7_200_000),
  });

  const plan = planResync({
    capMs: 60_000,
    mayWrite: true,
    progress: createMockLatestActivityProgress({ activity, serverTime }),
  });

  expect(plan).toMatchObject({ budgetMs: 60_000, kind: 'fast-forward' });
});

test('it measures the gap from the last play on this device over the time the server heard of it', () => {
  const serverTime = new Date('2026-07-14T12:00:00Z');

  const activity = createMockActivityData({ appendedAt: serverTime });

  const plan = planResync({
    awayMs: 600_000,
    mayWrite: true,
    progress: createMockLatestActivityProgress({ activity, serverTime }),
  });

  expect(plan).toMatchObject({ budgetMs: 600_000, kind: 'fast-forward' });
});

test('it never budgets past the time the server would accept', () => {
  const plan = planResync({
    awayMs: 7_200_000,
    mayWrite: true,
    progress: createMockLatestActivityProgress({ simBudgetMs: 900_000 }),
  });

  expect(plan).toMatchObject({ budgetMs: 900_000, kind: 'fast-forward' });
});

test('it caps the time away at the offline limit when the server states no budget', () => {
  const activity = createMockActivityData({ status: 'active' });

  const plan = planResync({
    awayMs: OFFLINE_PROGRESS_CAP_MS + 60_000,
    mayWrite: true,
    progress: { ...createMockLatestActivityProgress({ activity }), simBudgetMs: undefined },
  });

  expect(plan).toMatchObject({ budgetMs: OFFLINE_PROGRESS_CAP_MS, kind: 'fast-forward' });
});
