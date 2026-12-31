import type { LedgerPorts } from '@vers/ledger';
import type { ItemID } from '@vers/ledger-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { play } from '../storage/play';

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
          (right.returned_at_ms === null ||
            isInBuild(file, right.avatar_id, itemID) ||
            isInPlay(file, right.avatar_id, itemID)),
      ),
    )
    .map((itemID) => ({ itemID, untilMs: null }));
}

function isInBuild(file: Pick<SQLiteFile, 'read'>, avatarID: string, itemID: ItemID) {
  const [record] = file.read(
    play
      .selectFrom('play_records')
      .select('value_json')
      .where('avatar_id', '=', avatarID)
      .where('kind', '=', 'build'),
  );

  const build: unknown = JSON.parse(record?.value_json ?? 'null');

  return (
    typeof build === 'object' &&
    build !== null &&
    (('weapon' in build && build.weapon === itemID) ||
      ('body-armour' in build && build['body-armour'] === itemID))
  );
}

// an entry that waits for its proof names the item, or the one that opened a stage still open does
function isInPlay(file: Pick<SQLiteFile, 'read'>, avatarID: string, itemID: ItemID) {
  const entries = file.read(
    play
      .selectFrom('play_entries as e')
      .innerJoin('play_avatars as a', 'a.id', 'e.avatar_id')
      .select('e.id')
      .where('e.avatar_id', '=', avatarID)
      .where('e.void_at_ms', 'is', null)
      .where((entry) =>
        entry.or([
          entry('e.settled_at_ms', 'is', null),
          entry('e.id', '=', entry.ref('a.open_entry_id')),
          entry('e.id', '=', entry.ref('a.settled_open_entry_id')),
        ]),
      )
      .where((entry) =>
        entry(entry.fn<number>('instr', ['e.entry_json', entry.val(`"wear:${itemID}"`)]), '>', 0),
      )
      .limit(1),
  );

  return entries.length > 0;
}
