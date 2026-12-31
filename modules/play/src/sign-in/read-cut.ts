import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { PlayerCalls } from '../types';

type Named = Parameters<PlayerCalls['leaveDevice']>[1]['keep'][number];

// null when the game lacks the link that is named
export function readCut(tx: Tx, named: Named) {
  const avatarID = named.avatarID;
  const linkID = named.lastStoredID;

  const entries = play
    .selectFrom('play_entries')
    .select('position')
    .where('avatar_id', '=', avatarID);

  const [settled] = tx.all(
    entries.where('settled_at_ms', 'is not', null).orderBy('position', 'desc').limit(1),
  );

  const [history] = tx.all(
    play.selectFrom('play_histories').select('after_id').where('id', '=', named.historyID),
  );

  const least = settled?.position ?? 0;

  // settling deletes a stage's steps, so the link that a history began from can be gone
  if (linkID === null || linkID === history?.after_id) {
    return least;
  }

  const [entry] = tx.all(entries.where('id', '=', linkID).where('void_at_ms', 'is', null));

  const [step] = tx.all(
    play
      .selectFrom('play_steps as s')
      .innerJoin('play_entries as e', 'e.id', 's.open_entry_id')
      .select('s.position')
      .where('e.avatar_id', '=', avatarID)
      .where('s.id', '=', linkID),
  );

  const position = entry?.position ?? step?.position;

  return position === undefined ? null : Math.max(least, position);
}
