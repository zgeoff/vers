import type { Json } from '@vers/canonical-json';
import type { Tx } from '@vers/sqlite';
import { readAvatar } from '../create-avatar';
import { isJson } from '../open-avatar';
import { play } from '../storage/play';
import type { Player, PlayerCalls } from '../types';

export function readNodeID(key: unknown) {
  if (
    key === null ||
    typeof key !== 'object' ||
    !('kind' in key) ||
    key.kind !== 'node' ||
    !('id' in key) ||
    typeof key.id !== 'string'
  ) {
    throw new Error('Invalid node key');
  }

  return key.id;
}

export function readRecords(
  tx: Tx,
  player: Player,
  input: Parameters<PlayerCalls['readRecords']>[1],
): Awaited<ReturnType<PlayerCalls['readRecords']>> {
  const avatar = readAvatar(tx, player, input.avatarID);

  if (avatar.tip_id !== input.lastStoredID) {
    return { kind: 'moved' };
  }

  const values = new Map<string, Json>();

  const settled = tx.all(
    play
      .selectFrom('play_records')
      .select(['id', 'value_json'])
      .where('avatar_id', '=', avatar.id)
      .where('kind', '=', 'node'),
  );

  for (const row of settled) {
    const value: unknown = JSON.parse(row.value_json);

    if (!isJson(value)) {
      throw new Error('Invalid settled record');
    }

    values.set(row.id, value);
  }

  const pending = tx.all(
    play
      .selectFrom('play_entries')
      .select('stated_json')
      .where('avatar_id', '=', avatar.id)
      .where('settled_at_ms', 'is', null)
      .where('void_at_ms', 'is', null)
      .orderBy('position'),
  );

  for (const row of pending) {
    const stated: unknown = JSON.parse(row.stated_json ?? 'null');

    if (
      stated === null ||
      typeof stated !== 'object' ||
      !('puts' in stated) ||
      !Array.isArray(stated.puts)
    ) {
      throw new Error('Missing pending records');
    }

    const puts: ReadonlyArray<unknown> = stated.puts;

    for (const put of puts) {
      if (
        put === null ||
        typeof put !== 'object' ||
        !('key' in put) ||
        !('value' in put) ||
        !isJson(put.value)
      ) {
        throw new Error('Invalid pending record');
      }

      const id = readNodeID(put.key);

      if (put.value === null) {
        values.delete(id);
      } else {
        values.set(id, put.value);
      }
    }
  }

  const ids = [...values.keys()]
    .filter((id) => input.afterID === null || id > input.afterID)
    .toSorted();

  const records = ids
    .slice(0, 100)
    .map((id) => ({ key: { kind: 'node' as const, id }, value: values.get(id) ?? null }));

  return { kind: 'page', records, nextID: ids.length > 100 ? (ids[99] ?? null) : null };
}
