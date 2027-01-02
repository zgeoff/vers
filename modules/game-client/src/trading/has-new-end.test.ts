import { expect, test } from 'bun:test';
import { buildMockItem } from '../test-utils/build-mock-item';
import { hasNewEnd } from './has-new-end';
import type { Market, OwnListing } from './types';

function setupTest() {
  const item = buildMockItem();

  const buildMarket = (states: Readonly<Record<string, OwnListing['state']>>): Market => ({
    offers: [],
    listings: Object.entries(states).map(([listingID, state]) => ({
      listingID,
      item,
      price: 60,
      endsAtMs: 8_200_000,
      state,
    })),
  });

  return { buildMarket };
}

test.each([
  {
    name: 'nothing changed',
    before: { sword: 'open', axe: 'closed' } as const,
    after: { sword: 'open', axe: 'closed' } as const,
    expected: false,
  },
  {
    name: 'an old end went away',
    before: { sword: 'open', axe: 'closed' } as const,
    after: { sword: 'open' } as const,
    expected: false,
  },
  {
    name: 'a listing sold',
    before: { sword: 'open' } as const,
    after: { sword: 'sold' } as const,
    expected: true,
  },
  {
    name: 'a listing sold as an old end went away',
    before: { sword: 'open', axe: 'closed' } as const,
    after: { sword: 'sold' } as const,
    expected: true,
  },
])('it answers $expected when $name', (row) => {
  const ctx = setupTest();

  expect(hasNewEnd(ctx.buildMarket(row.before), ctx.buildMarket(row.after))).toBe(row.expected);
});

test('it finds no new end on the first read', () => {
  const ctx = setupTest();

  expect(hasNewEnd(undefined, ctx.buildMarket({ sword: 'sold' }))).toBe(false);
});

test('it finds no new end in a read that got no answer', () => {
  const ctx = setupTest();

  expect(hasNewEnd(ctx.buildMarket({ sword: 'open' }), null)).toBe(false);
});

test('it counts on a new end after a read that got no answer', () => {
  const ctx = setupTest();

  expect(hasNewEnd(null, ctx.buildMarket({ sword: 'sold' }))).toBe(true);
});
