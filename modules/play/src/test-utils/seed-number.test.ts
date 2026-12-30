import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { gameShape } from '../tables';
import { seedNumber } from './seed-number';

test('it changes only the requested avatar number', () => {
  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, gameShape);

  assert.ok(opened.kind === 'opened');

  onTestFinished(opened.file.close);

  engine.all('CREATE TABLE play_numbers(id TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT', []);
  engine.all("INSERT INTO play_numbers VALUES ('a',0), ('b',2)", []);

  opened.file.run((tx) => {
    seedNumber(tx, 'a', { value: 7 });
  });

  expect(engine.all('SELECT * FROM play_numbers ORDER BY id', [])).toStrictEqual([
    { id: 'a', value: 7 },
    { id: 'b', value: 2 },
  ]);
});
