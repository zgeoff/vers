import type { Contents } from '../types';

// Reads through a connection of its own, so the adapter can't vouch for itself.
export async function readDatabase(name: string): Promise<Contents> {
  const database = await readRequest(indexedDB.open(name));

  try {
    const tx = database.transaction([...database.objectStoreNames], 'readonly');

    const tables = await Promise.all(
      [...tx.objectStoreNames].map(async (table) => {
        const rows = await readRequest<Array<unknown>>(tx.objectStore(table).getAll());

        return [table, rows] as const;
      }),
    );

    return Object.fromEntries(tables);
  } finally {
    database.close();
  }
}

function readRequest<Value>(request: IDBRequest<Value>) {
  return new Promise<Value>((resolve, reject) => {
    request.addEventListener('success', () => {
      resolve(request.result);
    });

    request.addEventListener('error', () => {
      reject(request.error ?? new Error('IndexedDB request failed'));
    });
  });
}
