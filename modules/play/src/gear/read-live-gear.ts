import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import { parseStoredFact } from './parse-stored-fact';

export function readLiveGear(tx: Tx, avatarID: string) {
  return tx
    .all(
      play
        .selectFrom('play_rights')
        .select('fact_json')
        .where('avatar_id', '=', avatarID)
        .where('returned_at_ms', 'is', null)
        .orderBy('right_id'),
    )
    .map((row) => parseStoredFact(row.fact_json));
}
