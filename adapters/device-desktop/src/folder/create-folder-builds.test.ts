import { expect, test } from 'bun:test';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { createFolderBuilds } from './create-folder-builds';

function setupTest() {
  const folder = createTempDir('vers-builds').path;

  return { folder, builds: createFolderBuilds(folder, 9) };
}

test('it reads the newest build by its number', () => {
  const ctx = setupTest();

  for (const build of ['8', '10', '100', '11.part']) {
    mkdirSync(join(ctx.folder, build));
  }

  expect(ctx.builds.readNewer()).toBe(100);
});

test('it keeps nothing of a build that is half there', async () => {
  const ctx = setupTest();

  const adding = ctx.builds.add(10, async (folder) => {
    await writeFile(join(folder, 'vers-desktop'), 'half');

    throw new Error('The disk is full');
  });

  await expect(adding).rejects.toThrow('The disk is full');

  expect(readdirSync(ctx.folder)).toStrictEqual([]);
});

test('it removes every build but the one that runs and the newest', () => {
  const ctx = setupTest();

  for (const build of ['8', '9', '10', '11', '12.part']) {
    mkdirSync(join(ctx.folder, build));
  }

  writeFileSync(join(ctx.folder, 'current.txt'), '9');

  ctx.builds.removeOld();

  expect(readdirSync(ctx.folder).toSorted()).toStrictEqual(['11', '9', 'current.txt']);
});
