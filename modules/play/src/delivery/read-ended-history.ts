import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { DeliverInput, HistoryEnd } from '../types';

const ENDS: ReadonlyArray<HistoryEnd> = ['avatar-deleted', 'reset', 'signed-out', 'taken-over'];

export function readEndedHistory(tx: Tx, input: DeliverInput) {
  const [history] = tx.all(
    play
      .selectFrom('play_histories')
      .select(['end_reason', 'after_id'])
      .where('id', '=', input.historyID)
      .where('avatar_id', '=', input.avatarID),
  );

  if (!history) {
    return null;
  }

  const [last] = tx.all(
    play
      .selectFrom('play_entries')
      .select('id')
      .where('avatar_id', '=', input.avatarID)
      .where('history_id', '=', input.historyID)
      .where('void_at_ms', 'is', null)
      .orderBy('position', 'desc')
      .limit(1),
  );

  return {
    reason: ENDS.find((end) => end === history.end_reason) ?? 'taken-over',
    lastStoredID: last?.id ?? history.after_id,
  };
}
