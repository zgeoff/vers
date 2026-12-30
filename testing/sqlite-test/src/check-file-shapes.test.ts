import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { featuresShape } from '@vers/feature/tables';
import { saveShape } from '@vers/local-game/tables';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from './open-bun-engine';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'vers-feature-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const openEngine = () => openBunEngine(join(root, 'test.db'));

  const openSave = () => {
    const engine = openEngine();
    const opened = openFile(engine, saveShape);

    assert.ok(opened.kind === 'opened');

    onTestFinished(opened.file.close);

    return { all: engine.all, close: opened.file.close };
  };

  return { openEngine, openSave };
}

test.each([false, true])('it opens reader storage with existing feature rows %s', (upgrade) => {
  const ctx = setupTest();

  if (upgrade) {
    const engine = ctx.openEngine();

    const previous = openFile(engine, {
      ...featuresShape,
      migrations: featuresShape.migrations.slice(0, 1),
    });

    assert.ok(previous.kind === 'opened');

    try {
      engine.all("INSERT INTO feature_rows VALUES ('wolves','ada','kills','7')", []);
    } finally {
      previous.file.close();
    }
  }

  const engine = ctx.openEngine();
  const current = openFile(engine, featuresShape);

  assert.ok(current.kind === 'opened');

  try {
    expect(engine.all('PRAGMA user_version', [])).toStrictEqual([{ user_version: 2 }]);

    const rows = upgrade ? [{ feature: 'wolves', avatar_id: 'ada', id: 'kills', row: '7' }] : [];

    expect(engine.all('SELECT * FROM feature_rows', [])).toStrictEqual(rows);

    expect(engine.all('SELECT * FROM feature_cursors', [])).toStrictEqual([
      { reader: 'play', position: 0 },
    ]);
  } finally {
    current.file.close();
  }
});

test('it refuses unowned tables in a version zero features file', () => {
  const ctx = setupTest();
  const engine = ctx.openEngine();
  const initial = openFile(engine, { ...featuresShape, migrations: [] });

  assert.ok(initial.kind === 'opened');

  try {
    engine.all('CREATE TABLE feature_rows(id TEXT) STRICT', []);
  } finally {
    initial.file.close();
  }

  expect(openFile(ctx.openEngine(), featuresShape)).toStrictEqual({ kind: 'wrong-file' });
});

test('it keeps the account and loot root of a save after a reopen', () => {
  const ctx = setupTest();
  const first = ctx.openSave();

  first.all('INSERT INTO save_identity VALUES (1, ?, ?)', ['ada', new Uint8Array(32).fill(7)]);
  first.close();

  expect(ctx.openSave().all('SELECT account_id, loot_root FROM save_identity', [])).toStrictEqual([
    { account_id: 'ada', loot_root: new Uint8Array(32).fill(7) },
  ]);
});

test('it starts a new save with no account', () => {
  const ctx = setupTest();

  expect(ctx.openSave().all('SELECT * FROM save_identity', [])).toStrictEqual([]);
});

test.each([
  { name: 'a second account', values: [2, 'bo', new Uint8Array(32)] },
  { name: 'another root for the same save', values: [1, 'ada', new Uint8Array(32)] },
])('it refuses $name in a save', (row) => {
  const ctx = setupTest();
  const save = ctx.openSave();

  save.all('INSERT INTO save_identity VALUES (1, ?, ?)', ['ada', new Uint8Array(32).fill(7)]);

  expect(() => save.all('INSERT INTO save_identity VALUES (?, ?, ?)', row.values)).toThrow(
    /constraint failed/u,
  );
});

test.each([
  { name: 'an empty account ID', values: ['', new Uint8Array(32)] },
  { name: 'a root of 31 bytes', values: ['ada', new Uint8Array(31)] },
  { name: 'a root of 33 bytes', values: ['ada', new Uint8Array(33)] },
  { name: 'a root saved as text', values: ['ada', 'a'.repeat(32)] },
])('it refuses $name in a save', (row) => {
  const ctx = setupTest();
  const save = ctx.openSave();

  expect(() => save.all('INSERT INTO save_identity VALUES (1, ?, ?)', row.values)).toThrow(
    /constraint failed|cannot store/u,
  );
});
