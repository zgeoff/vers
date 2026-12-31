import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { DeliverInput, HistoryEnd } from '../types';

const ENDS: ReadonlyArray<HistoryEnd> = ['avatar-deleted', 'reset', 'signed-out', 'taken-over'];

// Says why a history that a request names has ended, and which of the request's play was stored
// before that. Null when this game never stored the history.
export function readEndedHistory(tx: Tx, input: DeliverInput) {
  const [history] = tx.all(
    play
      .selectFrom('play_histories')
      .select('end_reason')
      .where('id', '=', input.historyID)
      .where('avatar_id', '=', input.avatarID),
  );

  if (!history) {
    return null;
  }

  return {
    reason: ENDS.find((end) => end === history.end_reason) ?? 'taken-over',
    lastStoredID: readLastStoredID(tx, input),
  };
}

function readLastStoredID(tx: Tx, input: DeliverInput) {
  const ids = input.links.flatMap((link) => (link.kind === 'entry' ? [link.entry.id] : []));

  const stored = play
    .selectFrom('play_entries')
    .select('id')
    .where('avatar_id', '=', input.avatarID)
    .where('void_at_ms', 'is', null);

  const [last] = tx.all(stored.where('id', 'in', ids).orderBy('position', 'desc').limit(1));

  if (last || input.afterID === null) {
    return last?.id ?? null;
  }

  const [before] = [
    ...tx.all(stored.where('id', '=', input.afterID)),
    ...tx.all(
      play
        .selectFrom('play_steps')
        .select('id')
        .where('history_id', '=', input.historyID)
        .where('id', '=', input.afterID),
    ),
  ];

  return before?.id ?? null;
}
