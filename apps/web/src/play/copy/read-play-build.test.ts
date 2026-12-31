import { expect, test } from 'bun:test';
import { createTempDir, writeTreeFiles } from '@zgeoff/testing/fs';
import { readPlayBuild } from './read-play-build';

function setupTest() {
  const folder = createTempDir('play-build-');

  return { folder: folder.path };
}

test('it lists the files of the page, and leaves out the source maps', async () => {
  const ctx = setupTest();

  await writeTreeFiles(ctx.folder, {
    'play.html': '<html>',
    'assets/b.js': 'b',
    'assets/a.css': 'a',
    'assets/b.js.map': '{}',
  });

  const build = readPlayBuild(ctx.folder);

  expect(build).toStrictEqual({
    id: expect.stringMatching(/^[0-9a-f]{16}$/u),
    pageHash: new Bun.CryptoHasher('sha256').update('<html>').digest('hex'),
    files: ['/play/assets/a.css', '/play/assets/b.js'],
  });
});

test('it gives a build with another file another ID', async () => {
  const ctx = setupTest();

  await writeTreeFiles(ctx.folder, { 'play.html': '<html>', 'assets/a.js': 'a' });

  const first = readPlayBuild(ctx.folder);

  await writeTreeFiles(ctx.folder, { 'assets/b.js': 'b' });

  const second = readPlayBuild(ctx.folder);

  expect(second.id).not.toBe(first.id);
});
