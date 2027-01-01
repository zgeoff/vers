import type { Json } from '@vers/canonical-json';
import type { RecordKey } from '@vers/rules';
import { parseRecordKey } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import { readAvatar } from '../create-avatar';
import { isJson } from '../open-avatar';
import { play } from '../storage/play';
import type { Player, PlayerCalls } from '../types';

interface StoredRecord {
  readonly key: RecordKey;
  readonly value: Json;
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

  // a node ID never equals the ID of the build record
  const values = new Map<string, StoredRecord>();

  const settled = tx.all(
    play
      .selectFrom('play_records')
      .select(['kind', 'id', 'value_json'])
      .where('avatar_id', '=', avatar.id),
  );

  for (const row of settled) {
    const key = parseRecordKey({ kind: row.kind, id: row.id });
    const value: unknown = JSON.parse(row.value_json);

    if (!key || !isJson(value)) {
      throw new Error('Invalid settled record');
    }

    values.set(key.id, { key, value });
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
        !isJson(put.key) ||
        !isJson(put.value)
      ) {
        throw new Error('Invalid pending record');
      }

      const key = parseRecordKey(put.key);

      if (!key) {
        throw new Error('Invalid pending record');
      }

      if (put.value === null) {
        values.delete(key.id);
      } else {
        values.set(key.id, { key, value: put.value });
      }
    }
  }

  const ids = [...values.keys()]
    .filter((id) => input.afterID === null || id > input.afterID)
    .toSorted();

  const records = ids.slice(0, 100).flatMap((id) => values.get(id) ?? []);

  return { kind: 'page', records, nextID: ids.length > 100 ? (ids[99] ?? null) : null };
}
