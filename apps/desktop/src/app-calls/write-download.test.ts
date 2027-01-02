import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { writeDownload } from './write-download';

function setupTest() {
  return { folder: join(createTempDir('vers-downloads').path, 'Downloads') };
}

test('it names the file after its day, in a folder that it makes', async () => {
  const ctx = setupTest();

  const path = await writeDownload(ctx.folder, new Blob(['a save']), Date.UTC(2027, 0, 2, 23));

  expect([path, readFileSync(path, 'utf8')]).toStrictEqual([
    join(ctx.folder, 'vers-2027-01-02.save'),
    'a save',
  ]);
});

test('it replaces no download of the same day', async () => {
  const ctx = setupTest();
  const noon = Date.UTC(2027, 0, 2, 12);

  const first = await writeDownload(ctx.folder, new Blob(['first']), noon);
  const second = await writeDownload(ctx.folder, new Blob(['second']), noon);

  expect([second, readFileSync(first, 'utf8'), readFileSync(second, 'utf8')]).toStrictEqual([
    join(ctx.folder, 'vers-2027-01-02 (2).save'),
    'first',
    'second',
  ]);
});
