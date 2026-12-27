import { openFile } from '@vers/sqlite';
import type { FileShape } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';

const owners = {
  'game.db': ['play', 'ledger', 'reports'],
  'features.db': ['feature'],
  'accounts.db': ['accounts'],
  'save.db': ['device'],
};

export function readTableFaults(shape: FileShape) {
  const engine = openBunEngine(':memory:');

  const declared = new Map<string, string>();

  const readTables = () =>
    engine
      .all(
        "SELECT name FROM sqlite_schema WHERE type='table' AND name!='process' AND name NOT GLOB 'sqlite_*'",
        [],
      )
      .map((row) => String(row['name']));

  const opened = openFile(engine, {
    ...shape,
    migrations: shape.migrations.map((migration) => ({
      ...migration,
      up: (all) => {
        // Each migration's name begins with the owner, for example play-create.
        const owner = owners[shape.name].find(
          (name) => migration.name === name || migration.name.startsWith(`${name}-`),
        );

        migration.up((sql, values) => {
          const before = new Set(readTables());

          const rows = all(sql, values);

          for (const name of readTables()) {
            if (!before.has(name)) {
              declared.set(name, owner ?? '');
            }
          }

          return rows;
        });
      },
    })),
  });

  if (opened.kind !== 'opened') {
    throw new Error(`check 6: cannot open ${shape.name}`);
  }

  try {
    return readTables().filter((name) => {
      const owner = declared.get(name);

      return owner === undefined || owner.length === 0 || !name.startsWith(`${owner}_`);
    });
  } finally {
    opened.file.close();
  }
}
