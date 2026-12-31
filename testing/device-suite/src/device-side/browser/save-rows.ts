import { savedRowSchema } from '../../saved-row-schema';
import type { SavedRow } from '../../types';
import { SAVE } from './constants';

// The save as the browser holds it, read and changed past the device.
export const saveRows = { readRows, writeRow, eraseRows };

async function readRows(): Promise<ReadonlyArray<SavedRow>> {
  const database = await openSave();

  const rows: Array<SavedRow> = [];

  for (const table of database.objectStoreNames) {
    const found: unknown = await readRequest(
      database.transaction(table).objectStore(table).getAll(),
    );

    rows.push(...savedRowSchema.array().parse(found));
  }

  database.close();

  return rows;
}

function openSave() {
  return readRequest<IDBDatabase>(indexedDB.open(SAVE));
}

function readRequest<Value>(request: IDBRequest<Value>) {
  return new Promise<Value>((resolve, reject) => {
    request.addEventListener('success', () => {
      resolve(request.result);
    });

    request.addEventListener('error', () => {
      reject(request.error ?? new Error('The request failed'));
    });
  });
}

async function writeRow(row: SavedRow): Promise<void> {
  const database = await openSave();

  await readRequest(database.transaction(row.table, 'readwrite').objectStore(row.table).put(row));

  database.close();
}

// Leaves nothing, as when the player clears the site's data. It empties each database in place of
// deleting it, because WebKit holds a delete back while a worker that has just died still counts as
// connected, and that can take longer than a test has.
async function eraseRows(): Promise<void> {
  for (const found of await indexedDB.databases()) {
    if (found.name !== undefined) {
      const database = await readRequest(indexedDB.open(found.name));

      const tables = [...database.objectStoreNames];
      const transaction = database.transaction(tables, 'readwrite');

      await Promise.all(tables.map((table) => readRequest(transaction.objectStore(table).clear())));

      database.close();
    }
  }
}
