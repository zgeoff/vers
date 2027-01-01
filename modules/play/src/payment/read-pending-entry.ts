import { isJson } from '@vers/canonical-json';
import type { Entry } from '@vers/chain';
import { buildStep, isEntryIntact } from '@vers/chain';
import type { Tx } from '@vers/sqlite';
import { readGearFacts } from '../gear/read-gear-facts';
import { play } from '../storage/play';
import type { createVersionStore } from '../versions/create-version-store';
import type { Pending } from './types';

export function readPendingEntry(
  tx: Tx,
  id: string,
  readRules: ReturnType<typeof createVersionStore>['readRules'],
): Pending | null {
  const [avatar] = tx.all(
    play
      .selectFrom('play_avatars')
      .selectAll()
      .where('id', '=', id)
      .where('deleted_at_ms', 'is', null)
      .where('held_at_ms', 'is', null),
  );

  if (!avatar) {
    return null;
  }

  const [next] = tx.all(
    play
      .selectFrom('play_entries')
      .selectAll()
      .where('avatar_id', '=', id)
      .where('settled_at_ms', 'is', null)
      .where('void_at_ms', 'is', null)
      .orderBy('position')
      .limit(1),
  );

  if (!next) {
    return null;
  }

  const fields: unknown = JSON.parse(next.entry_json ?? 'null');
  const stated: unknown = JSON.parse(next.stated_json ?? 'null');

  if (fields === null || typeof fields !== 'object') {
    throw new Error('Missing entry');
  }

  const entry = { ...fields, stated };

  if (
    !isStoredEntry(entry) ||
    entry.id !== next.id ||
    entry.avatarID !== id ||
    entry.previousID !== (avatar.settled_entry_id ?? next.history_id) ||
    entry.version !== next.version ||
    entry.role !== next.role
  ) {
    throw new Error('Invalid pending entry');
  }

  const records = tx
    .all(play.selectFrom('play_records').selectAll().where('avatar_id', '=', id).orderBy('id'))
    .map((row) => ({ key: { kind: row.kind, id: row.id }, value: parseValue(row.value_json) }));

  const nodes = tx
    .all(
      play
        .selectFrom('play_revealed_nodes')
        .select(['node_id as id', 'seed', 'contents_roll as contentsRoll'])
        .where('avatar_id', '=', id)
        .orderBy('node_id'),
    )
    .map((node) => ({
      id: node.id,
      seed: node.seed,
      contentsRoll: node.contentsRoll,
      kind: 'revealed-node' as const,
    }));

  const openEntryID = avatar.settled_open_entry_id;
  let previousID = openEntryID ?? '';

  const steps =
    entry.role === 'closes' && openEntryID !== null
      ? tx
          .all(
            play
              .selectFrom('play_steps')
              .selectAll()
              .where('open_entry_id', '=', openEntryID)
              .orderBy('position'),
          )
          .map((row) => {
            const step = buildStep({
              openEntryID,
              previousID,
              atMs: row.at_ms,
              result: row.result,
            });

            if (step.id !== row.id) {
              throw new Error('Invalid stored step');
            }

            previousID = row.id;

            return step;
          })
      : [];

  const image = readRules(entry.version);

  return {
    rulesFile: image.rulesFile,
    entry: {
      ...entry,
      steps,
      nodes: nodes.filter((node) =>
        entry.facts.some((fact) => fact.id === `revealed-node:${node.id}`),
      ),
      gear: readGearFacts(tx, id, entry),
      content: image.content,
    },
    settled: {
      avatarID: id,
      entryID: avatar.settled_entry_id,
      openEntryID,
      mapSeed: avatar.map_seed,
      core: parseValue(avatar.settled_core_json ?? 'null'),
      records,
      xp: avatar.xp,
      level: avatar.level,
    },
  };
}

function isStoredEntry(value: unknown): value is Entry {
  return Reflect.apply(isEntryIntact, undefined, [value]) === true;
}

function parseValue(text: string) {
  const value: unknown = JSON.parse(text);

  if (!isJson(value)) {
    throw new Error('Invalid saved value');
  }

  return value;
}
