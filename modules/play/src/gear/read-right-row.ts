import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { OwnRight } from './types';

export function readRightRow(tx: Tx, right: Pick<OwnRight, 'avatarID' | 'rightID'>) {
  const [row] = tx.all(
    play
      .selectFrom('play_rights')
      .selectAll()
      .where('avatar_id', '=', right.avatarID)
      .where('right_id', '=', right.rightID),
  );

  return row ?? null;
}
