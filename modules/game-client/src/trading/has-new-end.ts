import type { Market } from './types';

// Whether a listing of the player's own can have ended between two reads of the market. `undefined`
// is before the first read, and `null` is a read that got no answer.
export function hasNewEnd(before: Market | null | undefined, after: Market | null): boolean {
  if (before === undefined || after === null) {
    return false;
  }

  if (before === null) {
    return true;
  }

  const ended = new Set(collectEndedIDs(before));

  return collectEndedIDs(after).some((listingID) => !ended.has(listingID));
}

function collectEndedIDs(market: Market): ReadonlyArray<string> {
  return market.listings
    .filter((listing) => listing.state !== 'open')
    .map((listing) => listing.listingID);
}
