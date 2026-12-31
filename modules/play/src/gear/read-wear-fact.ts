import { readItemLines } from '@vers/item';
import type { SentWearFact } from '@vers/rules';
import type { OwnRight, RightReader } from './types';

// null when the ledger doesn't let the avatar wear the item
export function readWearFact(right: OwnRight, ledger: RightReader): SentWearFact | null {
  const owned = ledger.readRight(right.avatarID, right.itemID);

  return (
    owned && {
      kind: 'wear',
      id: right.itemID,
      class: owned.item.class,
      lines: readItemLines(owned.item),
      rightID: right.rightID,
    }
  );
}
