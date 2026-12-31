import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';

const MOST_RETURNED_RIGHTS = 1000;

// keeps the fact of each entry that still waits for its proof
export function removeOldRights(tx: Tx, avatarID: string) {
  const old = tx.all(
    play
      .selectFrom('play_rights')
      .select('right_id')
      .where('avatar_id', '=', avatarID)
      .where('returned_at_ms', 'is not', null)
      .orderBy('returned_at_ms', 'desc')
      .orderBy('right_id')
      .limit(-1)
      .offset(MOST_RETURNED_RIGHTS),
  );

  if (old.length === 0) {
    return;
  }

  const ids = old.map((row) => row.right_id);

  tx.all(
    play
      .deleteFrom('play_rights')
      .where('avatar_id', '=', avatarID)
      .where('right_id', 'in', ids)
      .where((right) =>
        right.not(
          right.exists(
            right
              .selectFrom('play_entries as e')
              .select('e.id')
              .where('e.avatar_id', '=', avatarID)
              .where('e.settled_at_ms', 'is', null)
              .where('e.void_at_ms', 'is', null)
              .where((entry) =>
                entry(entry.fn<number>('instr', ['e.entry_json', 'play_rights.hash']), '>', 0),
              ),
          ),
        ),
      ),
  );
}
