import type { Engine } from '@vers/sqlite';

// Every row that a service holds, by table.
export function readTables(engine: Engine) {
  const tables = engine.all(
    "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    [],
  );

  return Object.fromEntries(
    tables.map((table) => {
      const name = String(table['name']);

      return [name, engine.all(`SELECT * FROM "${name}"`, [])] as const;
    }),
  );
}
