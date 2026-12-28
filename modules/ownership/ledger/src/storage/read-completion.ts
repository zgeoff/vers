import type { Tx } from '@vers/sqlite';
import { findSigner } from '../decisions/decide-batch';
import { receiptSchema, recordedMoves } from '../decisions/parse-batch';
import type { Completion } from '../types';
import { queries } from './queries';

export function readCompletion(tx: Tx, feature: string, avatarID: string, key: string): Completion {
  const query = queries
    .selectFrom('ledger_batches')
    .select(['moves', 'moved'])
    .where('feature', '=', feature)
    .where('key', '=', key);

  const [row] = tx.all(query);

  if (!row) {
    return { kind: 'absent' };
  }

  const moves = recordedMoves.safeParse(JSON.parse(row.moves));

  if (!moves.success) {
    return { kind: 'unknown' };
  }

  const signers = new Set(moves.data.map(findSigner));

  signers.delete(null);

  if (signers.size !== 1 || !signers.has(avatarID)) {
    return { kind: 'unknown' };
  }

  const moved = receiptSchema.safeParse(JSON.parse(row.moved));

  if (!moved.success) {
    return { kind: 'unknown' };
  }

  return { kind: 'completed', receipt: { kind: 'done', moved: moved.data } };
}
