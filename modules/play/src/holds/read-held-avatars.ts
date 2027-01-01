import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { HeldAvatar } from '../types';
import { parseHold } from './parse-hold';

export function readHeldAvatars(read: Tx['all']): ReadonlyArray<HeldAvatar> {
  const rows = read(
    play
      .selectFrom('play_avatars as a')
      .innerJoin('play_entries as e', (join) =>
        join.on('e.id', '=', (held) =>
          held.fn('json_extract', ['a.hold_json', held.val('$.entryID')]),
        ),
      )
      .select((held) => [
        'a.id',
        'a.held_at_ms',
        'a.hold_json',
        'e.version',
        held.fn<string>('json_extract', ['e.entry_json', held.val('$.kind')]).as('kind'),
        held
          .selectFrom('play_entries as later')
          .select((entry) => entry.fn.countAll<number>().as('total'))
          .whereRef('later.avatar_id', '=', 'a.id')
          .whereRef('later.position', '>', 'e.position')
          .where('later.settled_at_ms', 'is', null)
          .where('later.void_at_ms', 'is', null)
          .as('waiting'),
      ])
      .where('a.held_at_ms', 'is not', null)
      .where('a.deleted_at_ms', 'is', null)
      .orderBy('a.held_at_ms')
      .orderBy('a.id'),
  );

  const totals = new Map<number, number>();

  for (const row of rows) {
    totals.set(row.version, (totals.get(row.version) ?? 0) + 1);
  }

  return rows.map((row) => {
    const hold = parseHold(row.hold_json);

    return {
      avatarID: row.id,
      entryID: hold.entryID,
      entryKind: row.kind,
      version: row.version,
      othersOnVersion: (totals.get(row.version) ?? 1) - 1,
      differences: hold.differences,
      heldSinceMs: row.held_at_ms ?? 0,
      waitingEntries: row.waiting ?? 0,
    };
  });
}
