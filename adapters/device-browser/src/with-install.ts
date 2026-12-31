import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';

export interface SavedSession {
  readonly accountID: string;

  // of one login, so that a later one of the same account differs
  readonly signInID: string;
}

interface InstallSchema extends DBSchema {
  readonly file: { readonly key: string; readonly value: string };
  readonly version: { readonly key: number; readonly value: string };
  readonly session: { readonly key: string; readonly value: SavedSession };
  readonly device: { readonly key: string; readonly value: string };
}

// What this install holds beside the play: its ID, who is signed in, and the rules files. A
// connection lasts one use, so a browser that clears its storage leaves none that is broken.
export async function withInstall<Answer>(
  name: string,
  run: (database: IDBPDatabase<InstallSchema>) => Promise<Answer>,
): Promise<Answer> {
  const database = await openDB<InstallSchema>(`${name}-install`, 1, {
    upgrade: (opened) => {
      for (const table of ['file', 'version', 'session', 'device'] as const) {
        opened.createObjectStore(table);
      }
    },
  });

  try {
    return await run(database);
  } finally {
    database.close();
  }
}
