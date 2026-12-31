import type { PlayRow, PlaySelection, PlayStep, PlayStorage } from '@vers/device/storage';
import { toRows } from '@zgeoff/std';
import type { PlayEngine } from './types';

// A change runs in one transaction from start to end, with no wait in it. A throw undoes all of it.
export function createSQLiteStorage(engine: PlayEngine): PlayStorage {
  return {
    read: (first) =>
      new Promise((resolve) => {
        let read = first;

        for (;;) {
          const visited = read.visit(readScope(engine, read.scope));

          if ('value' in visited) {
            resolve(visited.value);

            return;
          }

          read = visited.next;
        }
      }),
    change: (first, canCommit) =>
      new Promise((resolve) => {
        engine.all('BEGIN IMMEDIATE', []);

        try {
          const isSaved = runSteps(engine, first) && canCommit();
          const end = isSaved ? 'COMMIT' : 'ROLLBACK';

          engine.all(end, []);

          resolve(isSaved);
        } catch (error) {
          undoOpen(engine);
          throw error;
        }
      }),
  };
}

function readScope(engine: PlayEngine, scope: PlayStep['scope']): ReadonlyArray<PlayRow> {
  return scope.flatMap((selection) => {
    const found =
      'ids' in selection
        ? selection.ids.flatMap((id) => [
            ...engine.all('SELECT value FROM device_rows WHERE kind=? AND owner=? AND place=?', [
              selection.table,
              ...buildPlace(id),
            ]),
          ])
        : readGroup(engine, selection);

    const saved = found.map((row): unknown => JSON.parse(String(row['value'])));

    return toRows<PlayRow>(saved);
  });
}

function buildPlace(id: PlayRow['id']): [string, number | string] {
  return [id[0] ?? '', id[1] ?? ''];
}

type Group = Exclude<PlaySelection, { readonly ids: unknown }>;

function readGroup(engine: PlayEngine, group: Group) {
  const [owner] = group.under;
  const limit = group.limit ?? -1;

  if (owner === undefined) {
    return engine.all(
      'SELECT value FROM device_rows WHERE kind=? AND owner>? ORDER BY owner, place LIMIT ?',
      [group.table, group.after ?? '', limit],
    );
  }

  return group.after === undefined
    ? engine.all('SELECT value FROM device_rows WHERE kind=? AND owner=? ORDER BY place LIMIT ?', [
        group.table,
        owner,
        limit,
      ])
    : engine.all(
        'SELECT value FROM device_rows WHERE kind=? AND owner=? AND place>? ORDER BY place LIMIT ?',
        [group.table, owner, group.after, limit],
      );
}

function runSteps(engine: PlayEngine, first: PlayStep) {
  let step: PlayStep | null = first;

  while (step) {
    const change = step.decide(readScope(engine, step.scope));

    if (!change) {
      return false;
    }

    for (const removal of change.removes) {
      removeSelected(engine, removal);
    }

    for (const row of change.puts) {
      engine.all('INSERT OR REPLACE INTO device_rows VALUES (?, ?, ?, ?)', [
        row.table,
        ...buildPlace(row.id),
        JSON.stringify({ table: row.table, id: row.id, value: row.value }),
      ]);
    }

    step = change.next;
  }

  return true;
}

type Removal = NonNullable<ReturnType<PlayStep['decide']>>['removes'][number];

function removeSelected(engine: PlayEngine, removal: Removal) {
  if ('ids' in removal) {
    for (const id of removal.ids) {
      engine.all('DELETE FROM device_rows WHERE kind=? AND owner=? AND place=?', [
        removal.table,
        ...buildPlace(id),
      ]);
    }
  } else {
    engine.all('DELETE FROM device_rows WHERE kind=? AND owner=?', [
      removal.table,
      removal.under[0],
    ]);
  }
}

function undoOpen(engine: PlayEngine) {
  try {
    engine.all('ROLLBACK', []);
  } catch {
    // SQLite rolls back a full disk by itself, and a second rollback throws
  }
}
