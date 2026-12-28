import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { featuresShape } from '@vers/features-tables';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from './open-bun-engine';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'vers-feature-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  return () => openBunEngine(join(root, featuresShape.name));
}

test.each([false, true])('it opens reader storage with existing feature rows %s', (upgrade) => {
  const open = setupTest();

  if (upgrade) {
    const engine = open();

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

  const engine = open();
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
  const open = setupTest();
  const engine = open();
  const initial = openFile(engine, { ...featuresShape, migrations: [] });

  assert.ok(initial.kind === 'opened');

  try {
    engine.all('CREATE TABLE feature_rows(id TEXT) STRICT', []);
  } finally {
    initial.file.close();
  }

  expect(openFile(open(), featuresShape)).toStrictEqual({ kind: 'wrong-file' });
});
