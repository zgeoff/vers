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

  // only an avatar with a right to an item can have named it
  const rights = file.read(
    play
      .selectFrom('play_rights')
      .select(['avatar_id', 'item_id', 'returned_at_ms'])
      .where('item_id', 'in', itemIDs),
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
