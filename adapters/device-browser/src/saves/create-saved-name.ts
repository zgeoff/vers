import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import { ONLY_KEY } from '../constants';

interface NameSchema extends DBSchema {
  readonly name: { readonly key: string; readonly value: string };
}

// The name of the save that plays, of all those whose names start with the root. One write changes
// it, so the next start opens the old save or the new one whole.
export function createSavedName(root: string) {
  const withNames = async <Answer>(
    run: (database: IDBPDatabase<NameSchema>) => Promise<Answer>,
  ): Promise<Answer> => {
    const database = await openDB<NameSchema>(`${root}-current`, 1, {
      upgrade: (opened) => {
        opened.createObjectStore('name');
      },
    });

    try {
      return await run(database);
    } finally {
      database.close();
    }
  };

  const write = (name: string) =>
    withNames(async (database) => {
      await database.put('name', name, ONLY_KEY);
    });

  return {
    write,

    // the first start names a save of its own
    open: async (): Promise<string> => {
      const saved = await withNames((database) => database.get('name', ONLY_KEY));

      if (saved !== undefined) {
        return saved;
      }

      const name = `${root}-${crypto.randomUUID()}`;

      await write(name);

      return name;
    },
  };
}
