import { expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { createTempDir } from '@zgeoff/testing/fs';
import { createFolderSettings } from './create-folder-settings';

function setupTest() {
  const folder = createTempDir('vers-settings').path;

  return { folder, start: () => createFolderSettings(folder) };
}

test('it keeps the old setting when the disk takes no new one', () => {
  const ctx = setupTest();
  const settings = ctx.start();

  settings.write('avatar', 'sage');

  // nothing can be written where the folder was
  rmSync(ctx.folder, { recursive: true });

  expect(() => {
    settings.write('avatar', 'rowan');
  }).toThrow();

  expect(settings.getItem('avatar')).toBe('sage');
});

test('it remembers each setting at the next start, but the ones that were removed', () => {
  const ctx = setupTest();
  const settings = ctx.start();

  settings.write('avatar', 'sage');
  settings.write('sound', 'off');
  settings.write('sound', null);

  const next = ctx.start();

  expect(next.readAll()).toStrictEqual({ avatar: 'sage' });
  expect([next.getItem('avatar'), next.getItem('sound')]).toStrictEqual(['sage', null]);
});

test('it starts with no settings', () => {
  const ctx = setupTest();

  expect(ctx.start().readAll()).toStrictEqual({});
});
