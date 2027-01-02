import { expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { createTempDir } from '@zgeoff/testing/fs';
import { createDiskSaveFolders } from './create-disk-save-folders';

function setupTest() {
  const root = createTempDir('vers-saves').path;
  const names: Array<string> = [];

  const folders = createDiskSaveFolders({
    root,
    writeName: (name) => {
      names.push(name);
    },
  });

  return { root, names, folders };
}

test('it makes a folder of its own for each save', async () => {
  const ctx = setupTest();

  const first = await ctx.folders.createEmpty();
  const second = await ctx.folders.createEmpty();

  first.files.writeBytes('game.db', new Uint8Array([1]));
  second.files.writeBytes('game.db', new Uint8Array([2]));

  expect(readdirSync(ctx.root)).toBeArrayOfSize(2);
  expect([...first.files.readBytes('game.db')]).toStrictEqual([1]);
});

test('it names a save only once it is the current one', async () => {
  const ctx = setupTest();

  const folder = await ctx.folders.createEmpty();

  const before = [...ctx.names];

  await ctx.folders.makeCurrent(folder);

  expect([before, ctx.names]).toStrictEqual([[], readdirSync(ctx.root)]);
});
