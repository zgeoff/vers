import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';

// what a restore from before each preparation loses
export function seedLostRights(tx: Tx, avatarID: string) {
  tx.all(play.deleteFrom('play_rights').where('avatar_id', '=', avatarID));
}
