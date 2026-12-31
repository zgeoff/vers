import type { ItemID } from '@vers/ledger-contract';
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
    typeof build === 'object' &&
    build !== null &&
    (('weapon' in build && build.weapon === itemID) ||
      ('body-armour' in build && build['body-armour'] === itemID))
  );
}

function probePlay(read: Tx['all'], avatarID: string, itemID: ItemID) {
  const entries = read(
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
