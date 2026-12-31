import type { LedgerPorts } from '@vers/ledger';
import type { ItemID } from '@vers/ledger-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { play } from '../storage/play';
import { probeInUse } from './probe-in-use';

// No clock can show that a disconnected device has sent its last use of an item, so none of them has
// an end time.
export function readInUse(
  file: Pick<SQLiteFile, 'read'>,
  itemIDs: ReadonlyArray<ItemID>,
): ReturnType<LedgerPorts['readInUse']> {
  if (itemIDs.length === 0) {
    return [];
  }

  // Only an avatar that the game prepared an item for can have named it. A returned right that was
  // never prepared has no hash, and its item can be another player's.
  const rights = file.read(
    play
      .selectFrom('play_rights')
      .select(['avatar_id', 'item_id', 'returned_at_ms'])
      .where('item_id', 'in', itemIDs)
      .where('hash', 'is not', null),
  );

  return itemIDs
    .filter((itemID) =>
      rights.some(
        (right) =>
          right.item_id === itemID &&
          (right.returned_at_ms === null || probeInUse(file.read, right.avatar_id, itemID)),
      ),
    )
    .map((itemID) => ({ itemID, untilMs: null }));
}
