import { hashCanonical } from '@vers/canonical-json';
import type { LedgerTransaction } from '@vers/ledger';
import type { Tx } from '@vers/sqlite';
import { readAvatar } from './create-avatar';
import { play } from './storage/play';
import type { OwnGoods, Player, PlayerCalls, Reward } from './types';

const PAGE_SIZE = 100;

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

  const encodeCursor = (row: Position) => {
    const hash = hashCanonical('reward-page', {
      avatarID,
      historyID,
      generation,
      position: row.position,
      id: row.id,
    });

    return `${row.position}.${hash}`;
  };

  let older = paid;

  if (cursor !== null) {
    const position = Number(cursor.split('.')[0]);

    if (!Number.isSafeInteger(position)) {
      return { kind: 'restart' };
    }

    const [prior] = tx.all(paid.where('position', '=', position));

    if (!prior || encodeCursor(prior) !== cursor) {
      return { kind: 'restart' };
    }

    older = paid.where('position', '<', position);
  }

  const rows = tx.all(older.orderBy('position', 'desc').limit(PAGE_SIZE + 1));

  if (rows.length === 0) {
    return cursor === null ? { kind: 'page', rewards: [], nextCursor: null } : { kind: 'restart' };
  }

  const page = rows.slice(0, PAGE_SIZE);
  const rewards: Array<Reward> = [];

  for (const row of page) {
    const batch = readBatch(row.id);

    if (!batch || row.paid_xp === null) {
      return { kind: 'restart' };
    }

    rewards.push({ entryID: row.id, xp: row.paid_xp, items: batch.items, counts: batch.counts });
  }

  const last = page.at(-1);

  return {
    kind: 'page',
    rewards,
    nextCursor: last && rows.length > PAGE_SIZE ? encodeCursor(last) : null,
  };
}
