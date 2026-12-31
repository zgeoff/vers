import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'vers-ledger-tables-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  writeFileSync(
    join(directory, '.oxlintrc.json'),
    JSON.stringify({
      categories: { correctness: 'off' },
      jsPlugins: [join(import.meta.dir, 'plugin.js')],
      rules: { 'vers/ledger-tables': 'error' },
    }),
  );

  return {
    lint: (path: string, source: string) => {
      const file = join(directory, path);

      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, source);

      return Bun.spawnSync(
        [resolve(import.meta.dir, '../../../node_modules/.bin/oxlint'), '-c', '.oxlintrc.json'],
        { cwd: directory },
      ).exitCode;
    },
  };
}

test.each([
  "export const table='ledger_items'",
  'export const table=`ledger_items`',
  "export const sql='CREATE TABLE ledger_wrong(id TEXT) STRICT'",
  "export const sql='DELETE FROM LEDGER_ITEMS'",
  `export const sql=\`SELECT \${1} FROM ledger_items\``,
])('it refuses a ledger table name outside the ledger in %s', (source) => {
  const ctx = setupTest();

  expect(ctx.lint('services/game/src/bad.ts', source)).toBe(1);
});

test.each([
  'modules/ledger/src/read-items.ts',
  'modules/ledger/src/tables/create-ledger.ts',
  'services/game/src/read-items.test.ts',
])('it accepts a ledger table name in %s', (path) => {
  const ctx = setupTest();

  expect(ctx.lint(path, "export const table='ledger_items'")).toBe(0);
});
