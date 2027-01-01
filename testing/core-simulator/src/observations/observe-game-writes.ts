import type { Engine } from '@vers/sqlite';
import { writeTriggers } from './write-triggers';

export function observeGameWrites(engine: Engine, record: (rows: ReadonlyArray<unknown>) => void) {
  const all = engine.all;

  writeTriggers(engine, 'temporary');

  return () => {
    const rows = all('SELECT * FROM observed ORDER BY rowid', []);

    if (rows.length > 0) {
      all('DELETE FROM observed', []);
      record(rows);
    }
  };
}
