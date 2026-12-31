import type { AvatarID } from '@vers/ledger-contract';
import { hashReadFact } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { Preparation } from './types';

const MOST_LIVE_RIGHTS = 100;

export function writeRights(
  tx: Tx,
  avatarID: AvatarID,
  preparations: ReadonlyArray<Preparation>,
): boolean {
  if (preparations.length === 0) {
    return true;
  }

  const live = tx.all(
    play
      .selectFrom('play_rights')
      .select('right_id')
      .where('avatar_id', '=', avatarID)
      .where('returned_at_ms', 'is', null),
  );

  if (live.length + preparations.length > MOST_LIVE_RIGHTS) {
    return false;
  }

  tx.all(
    play.insertInto('play_rights').values(
      preparations.map((preparation) => ({
        avatar_id: avatarID,
        right_id: preparation.right.rightID,
        history_id: preparation.right.historyID,
        item_id: preparation.right.itemID,
        hash: hashReadFact(preparation.fact),
        fact_json: JSON.stringify(preparation.fact),
        returned_at_ms: null,
      })),
    ),
  );

  return true;
}
