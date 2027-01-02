import { expect, test } from 'bun:test';
import type { LocalSave, SaveLoad } from '@vers/device-contract';
import { createSaveFiles } from './create-save-files';

function setupTest(save: Partial<LocalSave<Blob>>) {
  const done: Array<string> = [];

  const files = createSaveFiles({
    clock: { now: () => Date.UTC(2027, 0, 2, 23) },
    save: {
      download: () => Promise.resolve({ kind: 'refused' }),
      load: () => Promise.resolve({ kind: 'loaded' }),
      ...save,
    },
    writeDownload: (name, file) => {
      done.push(`download ${name}, ${file.size} bytes`);
    },
    forgetAvatar: () => {
      done.push('forget');
    },
    openPage: (path) => {
      done.push(path);
    },
  });

  return { files, done };
}

test('it writes a download that is named after the day', async () => {
  const ctx = setupTest({
    download: () => Promise.resolve({ kind: 'ready', file: new Blob(['save']) }),
  });

  const isDone = await ctx.files.download();

  expect(isDone).toBeTrue();
  expect(ctx.done).toStrictEqual(['download vers-2027-01-02.save, 4 bytes']);
});

test('it writes no file for a refused download', async () => {
  const ctx = setupTest({});

  const isDone = await ctx.files.download();

  expect(isDone).toBeFalse();
  expect(ctx.done).toStrictEqual([]);
});

test('it opens the avatars of a loaded save with none of them chosen', async () => {
  const ctx = setupTest({});

  await ctx.files.load(new Blob(['save']));

  expect(ctx.done).toStrictEqual(['forget', '/play/avatars']);
});

test('it stays on the page when a load is refused', async () => {
  const refused: SaveLoad = { kind: 'refused', why: 'damaged' };
  const ctx = setupTest({ load: () => Promise.resolve(refused) });

  const answer = await ctx.files.load(new Blob(['save']));

  expect(answer).toStrictEqual(refused);
  expect(ctx.done).toStrictEqual([]);
});
