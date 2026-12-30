import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { gameShape } from './index';

function setupTest() {
  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, gameShape);

  assert.ok(opened.kind === 'opened');

  onTestFinished(opened.file.close);

  return { all: engine.all };
}

test('it empties the terms of open holds alone on a restore', () => {
  const ctx = setupTest();

  ctx.all("INSERT INTO ledger_items VALUES ('sword','{}','ada'), ('axe','{}','ada')", []);

  ctx.all(
    `INSERT INTO ledger_holds VALUES ('market','open','sword','ada','[1]',NULL),
    ('market','ended','axe','ada','[2]',9)`,
    [],
  );

  gameShape.onRestore(ctx.all, 42);

  expect(ctx.all('SELECT id, terms FROM ledger_holds ORDER BY id', [])).toStrictEqual([
    { id: 'ended', terms: '[2]' },
    { id: 'open', terms: '[]' },
  ]);
});
