import type { Tx } from '@vers/sqlite';
import { readAvatar } from '../create-avatar';
import type { Player, PlayerCalls } from '../types';
import { readTipRecords } from './read-tip-records';

export function readRecords(
  tx: Tx,
  player: Player,
  input: Parameters<PlayerCalls['readRecords']>[1],
): Awaited<ReturnType<PlayerCalls['readRecords']>> {
  const avatar = readAvatar(tx, player, input.avatarID);

  if (avatar.tip_id !== input.lastStoredID) {
    return { kind: 'moved' };
  }

  const values = readTipRecords(tx, avatar.id);

  const ids = [...values.keys()]
    .filter((id) => input.afterID === null || id > input.afterID)
    .toSorted();

  const records = ids.slice(0, 100).flatMap((id) => values.get(id) ?? []);

  return { kind: 'page', records, nextID: ids.length > 100 ? (ids[99] ?? null) : null };
}
