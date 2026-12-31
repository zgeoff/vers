import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';

export function seedNodeRecord(tx: Tx, avatarID: string, id: string, isCleared: boolean) {
  tx.all(
    play.insertInto('play_records').values({
      avatar_id: avatarID,
      kind: 'node',
      id,
      value_json: JSON.stringify({ shape: 2, starts: 1, isCleared }),
    }),
  );
}
