import { expect, test } from 'bun:test';
import { buildMockContext } from './build-mock-context';

test('it builds a default context', () => {
  expect(buildMockContext()).toStrictEqual({
    statNames: [],
    nowMs: 0,
    caller: {
      kind: 'feature',
      name: 'market',
      limits: [{ name: 'gold', amount: 100 }],
      retired: false,
    },
    content: [
      { name: 'gold', title: 'Gold', most: 100, trades: true },
      { name: 'mark', title: 'Mark', most: 1, trades: false },
    ],
    accounts: [],
    signatures: [],
    inUse: [],
    grants: ['new', 'next'],
    crafts: [],
  });
});

test('it applies overrides on top of the defaults', () => {
  expect(buildMockContext({ nowMs: 123 })).toStrictEqual({ ...buildMockContext(), nowMs: 123 });
});
