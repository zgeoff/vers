import type { Engine } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-test/bun';

export function openLedgerEngine(path = ':memory:'): Engine {
  const engine = openBunEngine(path);

  return {
    ...engine,
    all(sql, values) {
      if (values.length > 32_766) {
        throw new Error('too many SQL variables');
      }

      return engine.all(sql, values);
    },
  };
}
