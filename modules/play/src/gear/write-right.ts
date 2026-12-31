import type { SentWearFact } from '@vers/rules';
import { hashReadFact } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { OwnRight } from './types';

const MOST_LIVE_RIGHTS = 100;

// false when the avatar has too many live rights already
export function writeRight(tx: Tx, right: OwnRight, fact: SentWearFact) {
  const live = tx.all(
    play
      .selectFrom('play_rights')
      .select('right_id')
      .where('avatar_id', '=', right.avatarID)
      .where('returned_at_ms', 'is', null),
  );

  if (live.length >= MOST_LIVE_RIGHTS) {
    return false;
  }

  tx.all(
    play.insertInto('play_rights').values({
      avatar_id: right.avatarID,
      right_id: right.rightID,
      history_id: right.historyID,
      item_id: right.itemID,
      hash: hashReadFact(fact),
      fact_json: JSON.stringify(fact),
      returned_at_ms: null,
    }),
  );

  return true;
}
