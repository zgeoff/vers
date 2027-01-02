import { expect, test } from 'bun:test';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { createFolderSavedName } from './create-folder-saved-name';

function setupTest() {
  const folder = createTempDir('vers-name').path;

  return { folder, savedName: createFolderSavedName(folder) };
}

test('it opens the same save at each start, in a folder that is there', () => {
  const ctx = setupTest();
  const name = ctx.savedName.open();
  const again = createFolderSavedName(ctx.folder).open();

  expect([again, readdirSync(ctx.folder).toSorted()]).toStrictEqual([name, ['current.json', name]]);
});

test('it opens the save that was named last', () => {
  const ctx = setupTest();

  ctx.savedName.open();
  ctx.savedName.write('save-loaded');

  expect(ctx.savedName.open()).toBe('save-loaded');
});

test('it removes each other save, and nothing else', () => {
  const ctx = setupTest();

  mkdirSync(join(ctx.folder, 'save-old'));
  mkdirSync(join(ctx.folder, 'save-now'));
  writeFileSync(join(ctx.folder, 'lock.db'), '');

  ctx.savedName.removeOthers('save-now');

  expect(readdirSync(ctx.folder).toSorted()).toStrictEqual(['lock.db', 'save-now']);
});

test('it refuses a name that leads out of the folder', () => {
  const ctx = setupTest();

  expect(() => {
    ctx.savedName.write('save-/../..');
  }).toThrow();
});
