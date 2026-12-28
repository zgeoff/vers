import { expect, onTestFinished, test } from 'bun:test';
import { openTestFile } from '@vers/sqlite-test';
import { seedNumber } from './seed-number';

test('it changes only the requested avatar number', () => {
  const ctx = openTestFile();

  onTestFinished(ctx.file.close);

  ctx.engine.all(
    'CREATE TABLE play_numbers(id TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT',
    [],
  );

  ctx.engine.all("INSERT INTO play_numbers VALUES ('a',0), ('b',2)", []);

  ctx.file.run((tx) => {
    seedNumber(tx, 'a', { value: 7 });
  });

  expect(ctx.engine.all('SELECT * FROM play_numbers ORDER BY id', [])).toStrictEqual([
    { id: 'a', value: 7 },
    { id: 'b', value: 2 },
  ]);
});
