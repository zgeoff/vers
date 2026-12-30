import { expect, test } from 'bun:test';
import { buildMockState } from './build-mock-state';

test('it builds a default state', () => {
  expect(buildMockState()).toStrictEqual({
    avatars: ['ada', 'bo'].map((id) => ({ id, economy: 'trade', deleted: false, changeNumber: 0 })),
    items: [],
    balances: [],
    faucets: [],
    holds: [],
    batches: [],
  });
});

test('it applies overrides on top of the defaults', () => {
  expect(buildMockState({ avatars: [] })).toStrictEqual({ ...buildMockState(), avatars: [] });
});
