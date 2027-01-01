import type { ItemID } from '@vers/ledger-contract';
import type { WornItems } from './types';

// Each item that an avatar wears, once. The order comes from the names of the slots, so it is the
// same however the record was written down.
export function collectWornIDs(worn: WornItems): ReadonlyArray<ItemID> {
  const slots = Object.entries(worn);

  slots.sort(([left], [right]) => (left < right ? -1 : 1));

  return [...new Set(slots.map(([, itemID]) => itemID))];
}
