import type { Hold } from '@vers/ledger-contract';
import type { Rows } from './types';

const LISTED_MS = 24 * 3_600_000;

// Writes the row of an item that the game holds for sale, unless the listing has one already. The
// time it ends comes from its ID, so a second try can't move it.
export function writeListing(
  shared: Rows,
  hold: Pick<Hold, 'holdID' | 'itemID' | 'owner' | 'terms'>,
) {
  const owner = hold.owner;
  const [term] = hold.terms;

  if (owner.kind !== 'avatar' || !term || shared.read(hold.holdID) !== null) {
    return;
  }

  const endsAtMs = readListedAtMs(hold.holdID) + LISTED_MS;

  shared.update(
    hold.holdID,
    () => ({
      kind: 'open',
      sellerID: owner.avatarID,
      itemID: hold.itemID,
      price: term.for.amount,
      endsAtMs,
    }),
    { dueAtMs: endsAtMs },
  );
}

// a listing's ID ends with the time at which its seller was first asked
export function readListedAtMs(listingID: string): number {
  return Number(listingID.slice(listingID.lastIndexOf('/') + 1));
}
