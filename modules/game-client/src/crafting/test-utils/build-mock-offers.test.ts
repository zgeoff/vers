import { expect, test } from 'bun:test';
import { buildMockOffers } from './build-mock-offers';

test('it offers one recipe for the sword, and takes what a test changes', () => {
  const page = buildMockOffers({ revision: 'new', nextID: 'sword' });

  expect([page.revision, page.nextID, page.offers[0]?.itemID]).toStrictEqual([
    'new',
    'sword',
    'sword',
  ]);
});
