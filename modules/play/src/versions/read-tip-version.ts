import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { PlayTables } from '../tables/play.generated';

// the version of the chain's last entry, below which it takes no new one
export function readTipVersion(
  tx: Tx,
  avatar: Pick<PlayTables['play_avatars'], 'tip_entry_id'>,
): number | null {
  if (avatar.tip_entry_id === null) {
    return null;
  }

  const [tip] = tx.all(
    play.selectFrom('play_entries').select('version').where('id', '=', avatar.tip_entry_id),
  );

  return tip?.version ?? null;
}
