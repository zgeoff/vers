import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import { probeInUse } from './probe-in-use';

const MOST_RETURNED_RIGHTS = 1000;

// Keeps the fact of each entry that still waits for its proof, and one right to each item in use,
// because only an avatar with a right to an item is asked whether it uses it.
export function removeOldRights(tx: Tx, avatarID: string) {
  const old = tx.all(
    play
      .selectFrom('play_rights')
      .select(['right_id', 'item_id'])
      .where('avatar_id', '=', avatarID)
      .where('returned_at_ms', 'is not', null)
      .orderBy('returned_at_ms', 'desc')
      .orderBy('right_id')
      .limit(-1)
      .offset(MOST_RETURNED_RIGHTS),
  );

  const kept = new Set<string>();
  const seen = new Set<string>();

  for (const row of old) {
    if (!seen.has(row.item_id) && probeInUse(tx.all, avatarID, row.item_id)) {
      kept.add(row.right_id);
    }

    seen.add(row.item_id);
  }

  const ids = old.map((row) => row.right_id).filter((id) => !kept.has(id));

  if (ids.length === 0) {
    return;
  }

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
