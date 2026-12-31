import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';

export function createHistory(tx: Tx, avatarID: string, id: string, now: number) {
  tx.all(
    play.insertInto('play_histories').values((query) => ({
      id,
      avatar_id: avatarID,
      after_id: query.selectFrom('play_avatars').select('tip_id').where('id', '=', avatarID),
      started_at_ms: now,
      end_reason: null,
      ended_at_ms: null,
    })),
  );

  tx.all(play.updateTable('play_avatars').set({ history_id: id }).where('id', '=', avatarID));

  // the device of this history goes on with the gear that is worn, and returns the rest
  tx.all(
    play
      .updateTable('play_rights')
      .set({ history_id: id })
      .where('avatar_id', '=', avatarID)
      .where('returned_at_ms', 'is', null),
  );

  return id;
}
