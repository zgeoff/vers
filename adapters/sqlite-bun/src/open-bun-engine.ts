import { Database } from 'bun:sqlite';
import { StorageError, checkValues } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';
import { z } from 'zod';
import { checkStatement } from '../../../libs/sqlite/src/check-statement';

const cell = z.union([z.string(), z.number(), z.instanceof(Uint8Array), z.null()]);

export function openBunEngine(path: string): Engine {
  let db: Database;

  try {
    db = new Database(path, { create: true, strict: true });
  } catch (error) {
    throwStorageError(error);
  }

  const all: Engine['all'] = (sql, values) => {
    checkStatement(sql);
    checkValues(values);

    try {
      return z.array(z.record(z.string(), cell)).parse(db.query(sql).all(...values));
    } catch (error) {
      return throwStorageError(error);
    }
  };

  try {
    all('PRAGMA busy_timeout=5000', []);
    all('PRAGMA journal_mode=WAL', []);
    all('PRAGMA synchronous=FULL', []);

    return {
      all,
      close: () => {
        db.close();
      },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

function throwStorageError(error: unknown): never {
  if (
    error instanceof Error &&
    'code' in error &&
    /^SQLITE_(?:FULL|IOERR|READONLY|CANTOPEN)/u.test(String(error.code))
  ) {
    throw new StorageError('SQLite storage failed', { cause: error });
  }

  throw error;
}
