import type { LedgerTransaction } from '@vers/ledger';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { NamedGoods, ReadNamesInput } from './types';

// What any player may know of another's goods: an item by its ID, and who has it. It leaves out an
// ID that the game doesn't know.
export function readNames(
  tx: Tx,
  input: ReadNamesInput,
  readOwnedItems: LedgerTransaction['readOwnedItems'],
): NamedGoods {
  const owned = readOwnedItems(input.itemIDs);
  const owners = owned.flatMap((row) => (row.owner === null ? [] : [row.owner]));

  const rows = tx.all(
    play
      .selectFrom('play_avatars')
      .select(['id', 'name'])
      .where('id', 'in', [...new Set([...input.avatarIDs, ...owners])])
      .where('deleted_at_ms', 'is', null),
  );

  const names = new Map(rows.map((row) => [row.id, row.name]));

  return {
    items: owned.map((row) => ({
      item: row.item,
      ownerName: row.owner === null ? null : (names.get(row.owner) ?? null),
    })),
    avatars: rows
      .filter((row) => input.avatarIDs.includes(row.id))
      .map((row) => ({ avatarID: row.id, name: row.name })),
  };
}
