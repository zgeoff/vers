import type { State } from '../decisions/types';

export function buildMockState(overrides: Partial<State> = {}): State {
  return {
    avatars: ['ada', 'bo'].map((id) => ({ id, economy: 'trade', deleted: false, changeNumber: 0 })),
    items: [],
    balances: [],
    faucets: [],
    holds: [],
    batches: [],
    ...overrides,
  };
}
