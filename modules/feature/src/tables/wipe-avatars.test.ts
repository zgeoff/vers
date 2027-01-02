import { expect, onTestFinished, test } from 'bun:test';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { featuresShape } from './index';

function setupTest() {
  const engine = openBunEngine(':memory:');

  onTestFinished(engine.close);

  const lastWipe = featuresShape.migrations.findLastIndex((migration) =>
    migration.name.startsWith('wipe-'),
  );

  openFile(engine, { ...featuresShape, migrations: featuresShape.migrations.slice(0, lastWipe) });

  return { all: engine.all, wipe: () => openFile(engine, featuresShape) };
}

test('it empties what each feature keeps about an avatar, and reads the reports from the start', () => {
  const ctx = setupTest();

  ctx.all("INSERT INTO feature_rows VALUES ('shop', 'sage', 'sale', '{}', 40)", []);
  ctx.all("INSERT INTO feature_reports VALUES (1, 'play', 'sage', 2, '{}', 10)", []);
  ctx.all("INSERT INTO feature_numbers VALUES ('play', 'sage', 2)", []);
  ctx.all("UPDATE feature_cursors SET position = 9 WHERE reader = 'play'", []);
  ctx.all("INSERT INTO feature_cursors VALUES ('shop', 4)", []);
  ctx.wipe();

  expect({
    rows: ctx.all('SELECT * FROM feature_rows', []),
    reports: ctx.all('SELECT * FROM feature_reports', []),
    numbers: ctx.all('SELECT * FROM feature_numbers', []),
    cursors: ctx.all('SELECT * FROM feature_cursors', []),
  }).toStrictEqual({
    rows: [],
    reports: [],
    numbers: [],
    cursors: [{ reader: 'play', position: 0 }],
  });
});
