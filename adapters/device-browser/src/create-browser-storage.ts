import type { PlayRead, PlayRow, PlaySelection, PlayStep, PlayStorage } from '@vers/device/storage';
import { ignoreRejection, toSettledResult } from '@zgeoff/std';
import type { IDBPDatabase, IDBPTransaction } from 'idb';
import { buildRange } from './build-range';
import { TABLES } from './constants';
import type { PlaySchema, PlayTable } from './types';

export function createBrowserStorage(database: IDBPDatabase<PlaySchema>): PlayStorage {
  return {
    read: (first) => readValue(database.transaction(TABLES, 'readonly'), first),
    change: async (first, canCommit) => {
      const tx = database.transaction(TABLES, 'readwrite');
      const ended = toSettledResult(tx.done);

      try {
        const isDecided = await runSteps(tx, first);

        if (!isDecided || !canCommit()) {
          tx.abort();

          await ended;

          return false;
        }

        tx.commit();
      } catch (error) {
        abortOpen(tx);

        await ended;

        throw error;
      }

      const result = await ended;

      if (result.status === 'rejected') {
        throw result.reason;
      }

      return true;
    },
  };
}

type Transaction<Mode extends IDBTransactionMode> = IDBPTransaction<
  PlaySchema,
  ReadonlyArray<PlayTable>,
  Mode
>;

async function readValue<Value>(tx: Transaction<'readonly'>, first: PlayRead<Value>) {
  ignoreRejection(tx.done, 'the request that an abort ends gives its own caller the failure');

  let read = first;

  for (;;) {
    const rows = await readScope(tx, read.scope);

    const visited = read.visit(rows);

    if ('value' in visited) {
      return visited.value;
    }

    read = visited.next;
  }
}

async function readScope(
  tx: Transaction<'readonly'> | Transaction<'readwrite'>,
  scope: PlayStep['scope'],
): Promise<ReadonlyArray<PlayRow>> {
  const found = await Promise.all(scope.map((selection) => readSelected(tx, selection)));

  return found.flat();
}

async function readSelected(
  tx: Transaction<'readonly'> | Transaction<'readwrite'>,
  selection: PlaySelection,
): Promise<ReadonlyArray<PlayRow>> {
  const table = tx.objectStore(selection.table);

  if (!('ids' in selection)) {
    return table.getAll(buildRange(selection), selection.limit);
  }

  const rows = await Promise.all(selection.ids.map((id) => table.get([...id])));

  return rows.filter((row) => row !== undefined);
}

async function runSteps(tx: Transaction<'readwrite'>, first: PlayStep) {
  let step: PlayStep | null = first;

  while (step) {
    const rows = await readScope(tx, step.scope);

    const change = step.decide(rows);

    if (!change) {
      return false;
    }

    await writeChange(tx, change);

    step = change.next;
  }

  return true;
}

type PlayChange = NonNullable<ReturnType<PlayStep['decide']>>;

async function writeChange(tx: Transaction<'readwrite'>, change: PlayChange) {
  const issued: Array<Promise<unknown>> = [];

  try {
    for (const removal of change.removes) {
      const table = tx.objectStore(removal.table);

      if ('ids' in removal) {
        issued.push(...removal.ids.map((id) => table.delete([...id])));
      } else {
        issued.push(table.delete(buildRange(removal)));
      }
    }

    for (const row of change.puts) {
      issued.push(tx.objectStore(row.table).put(row));
    }
  } catch (error) {
    await Promise.allSettled(issued);

    throw error;
  }

  await Promise.all(issued);
}

function abortOpen(tx: Transaction<'readwrite'>) {
  try {
    tx.abort();
  } catch {
    // a failed request may already have ended the transaction, and a second abort throws
  }
}
