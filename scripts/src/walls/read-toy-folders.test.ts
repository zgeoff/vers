import { expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { readToyFolders } from './read-toy-folders';

test('it lists each module that is not core, and no folder that holds no package', () => {
  const root = createTempDir('toy-folders-').path;

  for (const [path, text] of [
    ['walls.json', '{"core":["modules/play"],"names":{}}'],
    ['modules/play/package.json', '{}'],
    ['modules/stall/package.json', '{}'],
    ['modules/effect-flame/package.json', '{}'],
    ['modules/moved/node_modules/tool/package.json', '{}'],
  ] as const) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  expect(readToyFolders(root)).toStrictEqual(['modules/effect-flame', 'modules/stall']);
});
