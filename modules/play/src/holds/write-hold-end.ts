import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import { pickHoldStart } from '../versions/pick-hold-start';

// keeps when the hold began and ended, because the days of a replaced version stood still for it
export function writeHoldEnd(tx: Tx, avatarID: string, nowMs: number) {
  const [hold] = tx.all(
    play
      .selectFrom('play_avatars')
      .select(['held_at_ms', 'hold_started_at_ms', 'hold_ended_at_ms'])
      .where('id', '=', avatarID)
      .where('held_at_ms', 'is not', null),
  );

  if (!hold) {
    return;
  }

  tx.all(
    play
      .updateTable('play_avatars')
      .set({
        held_at_ms: null,
        hold_started_at_ms: pickHoldStart(hold),
        hold_ended_at_ms: nowMs,
      })
      .where('id', '=', avatarID),
  );
}
