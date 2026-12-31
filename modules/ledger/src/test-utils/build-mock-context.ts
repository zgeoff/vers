import type { Context } from '../decisions/types';

export function buildMockContext(overrides: Partial<Context> = {}): Context {
  return {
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
    ...overrides,
  };
}
