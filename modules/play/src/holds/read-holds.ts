import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { HeldAvatar } from '../types';
import { parseHold } from './parse-hold';

export type Hold = Pick<HeldAvatar, 'avatarID' | 'differences' | 'heldSinceMs' | 'version'>;

export function readHolds(read: Tx['all'], avatarID: string | null = null): ReadonlyArray<Hold> {
  const held = play
    .selectFrom('play_avatars as a')
    .innerJoin('play_entries as e', (join) =>
      join.on('e.id', '=', (row) => row.fn('json_extract', ['a.hold_json', row.val('$.entryID')])),
    )
    .select(['a.id', 'a.held_at_ms', 'a.hold_json', 'e.version'])
    .where('a.held_at_ms', 'is not', null)
    .where('a.deleted_at_ms', 'is', null)
    .orderBy('a.held_at_ms')
    .orderBy('a.id');

  const wanted = avatarID === null ? held : held.where('a.id', '=', avatarID);

  return read(wanted).map((row) => ({
    avatarID: row.id,
    version: row.version,
    differences: parseHold(row.hold_json).differences,
    heldSinceMs: row.held_at_ms ?? 0,
  }));
}
