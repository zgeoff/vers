import initSQLite from '@sqlite.org/sqlite-wasm';
import type { SAHPoolUtil } from '@sqlite.org/sqlite-wasm';
import { StorageError, checkValues } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';
import { checkStatement } from '../../../libs/sqlite/src/check-statement';
import type { BrowserFiles } from './types';

export async function openBrowserFiles(folder: string): Promise<BrowserFiles> {
  const sqlite = await initSQLite();

  const options = {
    directory: `/${folder}`,
    name: `vers-${folder.replaceAll('/', '-')}`,
    preserveOnInitFailure: true,
    forceReinitIfPreviouslyFailed: true,
  };

  const until = performance.now() + 5000;
  let pool: SAHPoolUtil;

  for (;;) {
    try {
      pool = await sqlite.installOpfsSAHPoolVfs(options);

      break;
    } catch (error) {
      if (performance.now() >= until) {
        throw error;
      }

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 50);
      });
    }
  }

  const files = new Map<string, Engine>();

  return {
    open: (name) => {
      if (files.has(name)) {
        throw new Error('Already open');
      }

      const db = new pool.OpfsSAHPoolDb(`/${name}`);

      const all: Engine['all'] = (sql, values) => {
        checkStatement(sql);
        checkValues(values);

        try {
          return db.selectObjects(sql, [...values]).map((row) =>
            Object.fromEntries(
              Object.entries(row).map(([key, value]) => {
                if (
                  value === null ||
                  typeof value === 'string' ||
                  typeof value === 'number' ||
                  value instanceof Uint8Array
                ) {
                  return [key, value] as const;
                }

                throw new RangeError('Unsupported SQLite value');
              }),
            ),
          );
        } catch (error) {
          if (
            error instanceof Error &&
            'resultCode' in error &&
            [8, 10, 13, 14].includes(Number(error.resultCode) & 255)
          ) {
            throw new StorageError('SQLite failed to write', { cause: error });
          }

          throw error;
        }
      };

      try {
        all('PRAGMA locking_mode=EXCLUSIVE', []);
        all('PRAGMA journal_mode=WAL', []);
        all('PRAGMA synchronous=FULL', []);

        const engine = {
          all,
          close: () => {
            db.close();
            files.delete(name);
          },
        };

        files.set(name, engine);

        return engine;
      } catch (error) {
        db.close();
        throw error;
      }
    },
    readBytes: (name) => {
      files.get(name)?.all('PRAGMA wal_checkpoint(FULL)', []);

      return pool.exportFile(`/${name}`);
    },
    writeBytes: (name, bytes) => {
      if (files.has(name)) {
        throw new Error('Already open');
      }

      // SQLite imports a byte array synchronously despite the package's promise declaration.
      const written: unknown = pool.importDb(`/${name}`, bytes);

      if (typeof written !== 'number') {
        throw new StorageError('Could not import SQLite file');
      }
    },
    close: () => {
      for (const file of files.values()) {
        file.close();
      }

      pool.pauseVfs();
    },
  };
}
