import { expect, test } from 'bun:test';
import { resolvePrefix, resolveSave } from './resolve-save';

test.each([
  { prepared: 1, current: 2, nowMs: 110, clockSeenMs: 90 },
  { prepared: 1, current: 1, nowMs: 90, clockSeenMs: 110 },
])('it rejects stale clock $prepared/$current at $nowMs', (clock) => {
  expect(resolveSave(clock, null, null)).toStrictEqual({ kind: 'moved' });
});

test('it preserves a newer stop during a delayed save', () => {
  const stop = { number: 3, repeats: null, afterDefeat: 'stop' } as const;

  expect(
    resolveSave({ prepared: 2, current: 2, nowMs: 90, clockSeenMs: 90 }, stop, {
      number: 2,
      repeats: null,
      afterDefeat: 'retry',
    }),
  ).toStrictEqual({ kind: 'ready', plan: stop });
});

test.each([
  { id: 'z', first: 2, expected: { kind: 'ready', stored: 1, undeliveredMs: 7 } },
  { id: 'a', first: 3, expected: { kind: 'ready', stored: 2, undeliveredMs: 0 } },
  { id: 'z', first: 3, expected: { kind: 'missing' } },
  { id: null, first: 1, expected: { kind: 'ready', stored: 0, undeliveredMs: 10 } },
  { id: 'unknown', first: 1, expected: { kind: 'missing' } },
])('it reconciles $id with links retained from $first', (row) => {
  const positions = new Map([
    [null, { position: 0, playedMs: 0 }],
    ['z', { position: 1, playedMs: 3 }],
    ['a', { position: 2, playedMs: 10 }],
  ]);

  expect(resolvePrefix(positions, row.id, row.first, 10)).toStrictEqual(row.expected);
});
