import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { GearInput, Player, ReturnedGear } from '../types';
import { probeOwnHistory } from './probe-own-history';
import { readRightRow } from './read-right-row';
import { removeOldRights } from './remove-old-rights';

export function returnGear(tx: Tx, player: Player, input: GearInput, nowMs: number): ReturnedGear {
  if (!probeOwnHistory(tx, player, input)) {
    return { kind: 'refused' };
  }

  const row = readRightRow(tx, input);

  if (row && row.item_id !== input.itemID) {
    return { kind: 'refused' };
  }

  if (row && row.returned_at_ms !== null) {
    return { kind: 'returned' };
  }

  const returned = {
    avatar_id: input.avatarID,
    right_id: input.rightID,
    history_id: input.historyID,
    item_id: input.itemID,
    returned_at_ms: nowMs,
  };

  // a right that the game never prepared is kept too, so that a late call can't prepare it
  tx.all(
    play
      .insertInto('play_rights')
      .values({ ...returned, hash: null, fact_json: null })
      .onConflict((conflict) =>
        conflict.columns(['avatar_id', 'right_id']).doUpdateSet({ returned_at_ms: nowMs }),
      ),
  );

  removeOldRights(tx, input.avatarID);

  return { kind: 'returned' };
}
