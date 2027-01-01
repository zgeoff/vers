import { isJson } from '@vers/canonical-json';
import type { ItemID } from '@vers/ledger-contract';
import { collectWornIDs, parseBuildRecord } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';

export function probeInUse(read: Tx['all'], avatarID: string, itemID: ItemID): boolean {
  return probeBuild(read, avatarID, itemID) || probePlay(read, avatarID, itemID);
}

function probeBuild(read: Tx['all'], avatarID: string, itemID: ItemID) {
  const [record] = read(
    play
      .selectFrom('play_records')
      .select('value_json')
      .where('avatar_id', '=', avatarID)
      .where('kind', '=', 'build'),
  );

  const build: unknown = JSON.parse(record?.value_json ?? 'null');

  return (
    build !== null && isJson(build) && collectWornIDs(parseBuildRecord(build).worn).includes(itemID)
  );
}

// Delivery takes a fact of an item only with a live right to it. A player can write anything in the
// rest of an entry, the ID of another player's item included.
function probePlay(read: Tx['all'], avatarID: string, itemID: ItemID) {
  const factID = `wear:${itemID}`;

  const entries = read(
    play
      .selectFrom('play_entries as e')
      .innerJoin('play_avatars as a', 'a.id', 'e.avatar_id')
      .select('e.entry_json')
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
        entry(entry.fn<number>('instr', ['e.entry_json', entry.val(`"${factID}"`)]), '>', 0),
      ),
  );

  return entries.some((entry) => parseFactIDs(entry.entry_json).includes(factID));
}

function parseFactIDs(entryJSON: string | null): ReadonlyArray<string> {
  const entry: unknown = JSON.parse(entryJSON ?? 'null');

  if (typeof entry !== 'object' || entry === null || !('facts' in entry)) {
    return [];
  }

  const facts: ReadonlyArray<unknown> = Array.isArray(entry.facts) ? entry.facts : [];

  return facts.flatMap((fact) =>
    typeof fact === 'object' && fact !== null && 'id' in fact && typeof fact.id === 'string'
      ? fact.id
      : [],
  );
}
