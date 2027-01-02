import type { SQLiteFile } from '@vers/sqlite';
import { play } from '../storage/play';
import type { AvatarAnswer } from './types';

// SQLite puts both names in lower case, as it does in the index that keeps names apart. JavaScript
// does it otherwise for some letters.
export function readAvatarID(read: SQLiteFile['read'], name: string): AvatarAnswer {
  const [row] = read(
    play
      .selectFrom('play_avatars')
      .select('id')
      .where((column) =>
        column(column.fn('lower', ['name']), '=', column.fn('lower', [column.val(name)])),
      )
      .where('deleted_at_ms', 'is', null),
  );

  return row ? { kind: 'found', avatarID: row.id } : { kind: 'not-found' };
}
