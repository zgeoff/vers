import type { Listing, Rows } from './types';

// how long a seller can still read how a listing ended
const SHOWN_MS = 7 * 24 * 3_600_000;

type Ended = Exclude<Listing['kind'], 'open'>;

// Notes how a listing ended, and has the row come up again once the seller has had time to read it.
export function writeEnd(shared: Rows, listingID: string, kind: Ended, nowMs: number) {
  const row = shared.read(listingID);

  if (row?.kind === 'open') {
    shared.update(listingID, () => ({ ...row, kind }), { dueAtMs: nowMs + SHOWN_MS });
  }
}
