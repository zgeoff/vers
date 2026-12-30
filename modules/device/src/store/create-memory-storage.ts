import type { PlayRead, PlayRow, PlaySelection, PlayStep, PlayStorage, PlayTable } from '../types';

type Rows = ReadonlyMap<string, PlayRow>;

type Tables = ReadonlyMap<PlayTable, Rows>;

export function createMemoryStorage(): PlayStorage {
  let tables: Tables = new Map();

  return {
    read: (first) =>
      new Promise((resolve) => {
        resolve(pickValue(tables, first));
      }),
    change: (first, canCommit) =>
      new Promise((resolve) => {
        const next = buildTables(tables, first);
        const isSaved = next !== null && canCommit();

        if (isSaved) {
          tables = next;
        }

        resolve(isSaved);
      }),
  };
}

function pickValue<Value>(tables: Tables, first: PlayRead<Value>) {
  let read = first;

  for (;;) {
    const visited = read.visit(structuredClone(collectScope(tables, read.scope)));

    if ('value' in visited) {
      return visited.value;
    }

    read = visited.next;
  }
}

function collectScope(tables: Tables, scope: PlayRead<unknown>['scope']) {
  return scope.flatMap((selection) => collectSelected(tables, selection));
}

function collectSelected(tables: Tables, selection: PlaySelection): Array<PlayRow> {
  const table = tables.get(selection.table);

  if (!table) {
    return [];
  }

  if ('ids' in selection) {
    return selection.ids.flatMap((id) => table.get(buildKey(id)) ?? []);
  }

  const [under] = selection.under;
  const after = selection.after;

  return [...table.values()]
    .filter(
      (row) =>
        (under === undefined || row.id[0] === under) &&
        (after === undefined || compareParts(row.id.at(-1), after) > 0),
    )
    .toSorted((left, right) => compareParts(left.id.at(-1), right.id.at(-1)))
    .slice(0, selection.limit);
}

function buildKey(id: PlayRow['id']) {
  return JSON.stringify(id);
}

function compareParts(left: number | string | undefined, right: number | string | undefined) {
  if (left === right || left === undefined || right === undefined) {
    return 0;
  }

  return left < right ? -1 : 1;
}

function buildTables(before: Tables, first: PlayStep): Tables | null {
  const tables = new Map(before);
  const copies = new Map<PlayTable, Map<string, PlayRow>>();

  const getCopy = (table: PlayTable) => {
    const copy = copies.get(table) ?? new Map(tables.get(table));

    copies.set(table, copy);
    tables.set(table, copy);

    return copy;
  };

  let step: PlayStep | null = first;

  while (step) {
    const change = step.decide(structuredClone(collectScope(tables, step.scope)));

    if (!change) {
      return null;
    }

    for (const selection of change.removes) {
      for (const row of collectSelected(tables, selection)) {
        getCopy(row.table).delete(buildKey(row.id));
      }
    }

    for (const row of change.puts) {
      getCopy(row.table).set(buildKey(row.id), structuredClone(row));
    }

    step = change.next;
  }

  return tables;
}
