import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { AvatarAnswer } from './types';

// It takes the name in upper or lower case, as the rule that keeps names apart does.
export function readAvatarID(tx: Tx, name: string): AvatarAnswer {
  const [row] = tx.all(
    play
      .selectFrom('play_avatars')
      .select('id')
      .where((column) => column.fn<string>('lower', ['name']), '=', name.toLowerCase())
      .where('deleted_at_ms', 'is', null),
  );

  return row ? { kind: 'found', avatarID: row.id } : { kind: 'not-found' };
}
