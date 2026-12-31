import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';

// where the avatar's paid play ends, which nothing may cut
export function readPaidPosition(tx: Tx, avatarID: string) {
  const [settled] = tx.all(
    play
      .selectFrom('play_entries')
      .select('position')
      .where('avatar_id', '=', avatarID)
      .where('settled_at_ms', 'is not', null)
      .orderBy('position', 'desc')
      .limit(1),
  );

  return settled?.position ?? 0;
}
