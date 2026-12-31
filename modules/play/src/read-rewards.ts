import { hashCanonical } from '@vers/canonical-json';
import type { LedgerTransaction } from '@vers/ledger';
import type { Tx } from '@vers/sqlite';
import { readAvatar } from './create-avatar';
import { play } from './storage/play';
import type { OwnGoods, Player, PlayerCalls, Reward } from './types';

interface Scan {
  avatarID: string;
  cursor: string | null;
}

interface Position {
  position: number;
  id: string;
}

export function readGoods(
  tx: Tx,
  player: Player,
  input: Parameters<PlayerCalls['readGoods']>[1],
  ledger: Pick<LedgerTransaction, 'readAccount' | 'listGear'>,
): OwnGoods {
  const id = readAvatar(tx, player, input.avatarID).id;

  return { account: ledger.readAccount(id), gear: ledger.listGear(id, input.afterID) };
}

export function readRewards(
  tx: Tx,
  player: Player,
  input: Scan,
  readBatch: LedgerTransaction['readBatch'],
):
  | { kind: 'page'; rewards: ReadonlyArray<Reward>; nextCursor: string | null }
  | { kind: 'restart' } {
  const avatarID = input.avatarID;
  const cursor = input.cursor;
  const historyID = readAvatar(tx, player, avatarID).history_id;
  const [rowGeneration] = tx.all(play.selectFrom('play_reward_generation').select('generation'));

  if (!rowGeneration) {
    throw new Error('Missing reward generation');
  }

  const generation = rowGeneration.generation;

  const paid = play
    .selectFrom('play_entries')
    .where('avatar_id', '=', avatarID)
    .where('role', '=', 'closes')
    .where('void_at_ms', 'is', null)
    .where('settled_at_ms', 'is not', null)
    .select(['position', 'id', 'paid_xp']);

  if (
    cursor !== null &&
    (!/^[1-9]\d{0,15}\.[1-9]\d{0,15}\.[0-9a-f]{64}$/u.test(cursor) ||
      !Number.isSafeInteger(Number(cursor.split('.')[0])))
  ) {
    return { kind: 'restart' };
  }

  const [end, start] = cursor?.split('.') ?? [];

  const [upper] = tx.all(
    (cursor === null ? paid : paid.where('position', '=', Number(end) || 0))
      .orderBy('position', 'desc')
      .limit(1),
  );

  if (!upper) {
    return cursor === null ? { kind: 'page', rewards: [], nextCursor: null } : { kind: 'restart' };
  }

  const through = upper.position;
  const close = upper.id;

  const encodeCursor = (row: Position) =>
    [
      through,
      row.position,
      hashCanonical('reward-page', {
        avatarID,
        historyID,
        generation,
        through,
        close,
        position: row.position,
        id: row.id,
      }),
    ].join('.');

  let after = 0;

  if (cursor !== null) {
    after = Number(start);

    if (!Number.isSafeInteger(after) || after < 1 || after >= through) {
      return { kind: 'restart' };
    }

    const [prior] = tx.all(paid.where('position', '=', after));

    if (!prior || encodeCursor(prior) !== cursor) {
      return { kind: 'restart' };
    }
  }

  const rows = tx.all(
    paid
      .where('position', '>', after)
      .where('position', '<=', through)
      .orderBy('position')
      .limit(100),
  );

  const rewards: Array<Reward> = [];

  for (const row of rows) {
    const batch = readBatch(row.id);

    if (!batch || row.paid_xp === null) {
      return { kind: 'restart' };
    }

    rewards.push({ entryID: row.id, xp: row.paid_xp, items: batch.items, counts: batch.counts });
  }

  const last = rows.at(-1);

  if (!last) {
    return { kind: 'restart' };
  }

  return {
    kind: 'page',
    rewards,
    nextCursor: last.position === through ? null : encodeCursor(last),
  };
}
