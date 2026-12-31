import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { gameShape } from '../tables';
import { seedNodeRecord } from './seed-node-record';

test('it stores the settled record of one node', () => {
  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, gameShape);

  assert.ok(opened.kind === 'opened');

  onTestFinished(opened.file.close);

  opened.file.run((tx) => {
    seedNodeRecord(tx, 'avatar', '1_0', true);
  });

  expect(engine.all('SELECT * FROM play_records', [])).toStrictEqual([
    {
      avatar_id: 'avatar',
      kind: 'node',
      id: '1_0',
      value_json: '{"shape":2,"starts":1,"isCleared":true}',
    },
  ]);
});
