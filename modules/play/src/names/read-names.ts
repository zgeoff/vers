import type { ItemContent } from '@vers/item';
import type { LedgerTransaction } from '@vers/ledger';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import { collectNamedCrafts } from './collect-named-crafts';
import type { NamedGoods, ReadNamesInput } from './types';

interface NameSources {
  readonly readOwnedItems: LedgerTransaction['readOwnedItems'];

  // the live item content, or null when no version is live
  readonly readItemContent: () => ItemContent | null;
}

// What any player may know of another's goods: an item by its ID, who has it, and what a craft may
// add to it. It leaves out an ID that the game doesn't know.
export function readNames(tx: Tx, input: ReadNamesInput, sources: NameSources): NamedGoods {
  const owned = sources.readOwnedItems(input.itemIDs);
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
    crafts: readNamedCrafts(input.crafts, sources),
  };
}

function readNamedCrafts(
  crafts: ReadNamesInput['crafts'],
  sources: NameSources,
): NamedGoods['crafts'] {
  // most questions craft nothing, and the live content is large
  if (crafts.length === 0) {
    return [];
  }

  const rows = sources.readOwnedItems(crafts.map((craft) => craft.itemID));

  return collectNamedCrafts(
    crafts,
    rows.map((row) => row.item),
    sources.readItemContent(),
  );
}
