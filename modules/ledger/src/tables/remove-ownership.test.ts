import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { ledgerShape } from '../test-utils/ledger-shape';
import { removeOwnership } from './remove-ownership';

function setupTest() {
  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, ledgerShape);

  assert.ok(opened.kind === 'opened');

  onTestFinished(opened.file.close);

  return { all: engine.all };
}

test('it removes what every avatar owns, and keeps the economy each one is in', () => {
  const ctx = setupTest();

  ctx.all("INSERT INTO ledger_avatars VALUES ('sage', 'trade', 3, NULL)", []);
  ctx.all("INSERT INTO ledger_items VALUES ('sword', '{}', 'sage')", []);
  ctx.all("INSERT INTO ledger_balances VALUES ('sage', 'gold', 50, 'grant')", []);
  ctx.all("INSERT INTO ledger_holds VALUES ('market', 'sale', 'sword', 'sage', '{}', NULL)", []);
  ctx.all("INSERT INTO ledger_batches VALUES ('shop', 'key', '[]', '[]', '[]', 10)", []);
  ctx.all("INSERT INTO ledger_faucets VALUES ('shop', 'gold', 1, 50)", []);

  removeOwnership(ctx.all);

  const filled = ctx
    .all("SELECT name FROM sqlite_master WHERE type = 'table' AND name GLOB 'ledger_*'", [])
    .map((row) => String(row['name']))
    .filter((table) => ctx.all(`SELECT * FROM ${table}`, []).length > 0);

  expect(filled).toStrictEqual(['ledger_avatars']);
});
