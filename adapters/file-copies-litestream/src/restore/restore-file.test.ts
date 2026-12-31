import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { withFileLock } from '@zgeoff/std/with-file-lock';
import { buildFilePaths } from '../build-file-paths';
import { runLitestream } from '../litestream/run-litestream';
import { notesShape } from '../test-utils/notes-shape';
import { readTestLitestream } from '../test-utils/read-test-litestream';
import { restoreFile } from './restore-file';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'restore-file-'));
  const disk = join(directory, 'disk');
  const path = join(disk, 'game.db');

  mkdirSync(disk);

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const copies = join(directory, 'copies');
  const litestream = readTestLitestream(path, copies);

  return {
    disk,
    copies,
    file: {
      shape: notesShape,
      openEngine: openBunEngine,
      path,
      waitMs: 60_000,
      litestream,
      clock: { now: Date.now },
    },
    writeCopy: async () => {
      const engine = openBunEngine(path);

      openFile(engine, notesShape);

      engine.all("INSERT INTO notes_kept(state) VALUES ('open')", []);

      const run = await runLitestream(litestream, [
        'replicate',
        '-config',
        litestream.config,
        '-once',
      ]);

      engine.close();

      expect(run.code).toBe(0);
    },
  };
}

test('it checks the copy beside the file, and says when the copy was made', async () => {
  const ctx = setupTest();
  const startedAtMs = Date.now();

  await ctx.writeCopy();

  const nowMs = startedAtMs + 120_000;

  const restored = await restoreFile({ ...ctx.file, clock: { now: () => nowMs } }, null);

  expect(restored).toStrictEqual({
    kind: 'restored',

    // Litestream keeps whole seconds
    copiedAtMs: expect.toBeWithin(startedAtMs - 1000, Date.now() + 1),
    lostMs: expect.toBeWithin(110_000, 121_001),
    startsAtMs: nowMs + 60_000,
  });

  expect(readdirSync(ctx.disk)).toIncludeAllMembers(['game.db', 'game.db.restored']);
});

test('it reports a file with no copy', async () => {
  const ctx = setupTest();

  const restored = await restoreFile(ctx.file, null);

  expect(restored).toStrictEqual({ kind: 'no-copy' });
});

test('it fails when the first change is missing from the copy', async () => {
  const ctx = setupTest();

  await ctx.writeCopy();
  await ctx.writeCopy();

  // the whole copies of the file, which its later changes build on
  rmSync(join(ctx.copies, 'ltx/9'), { recursive: true });

  const restored = await restoreFile(ctx.file, null);

  expect(restored).toMatchObject({ kind: 'failed' });
  expect(readdirSync(ctx.disk)).not.toContain('game.db.restored');
});

test('it fails while another restore of the file runs', async () => {
  const ctx = setupTest();

  await ctx.writeCopy();

  const locked = await withFileLock(buildFilePaths(ctx.file.path).lock, () =>
    restoreFile(ctx.file, null),
  );

  expect(locked).toStrictEqual({
    kind: 'ran',
    value: {
      kind: 'failed',
      why: 'Another restore of this file is running. Wait for it to end.',
    },
  });
});

test('it refuses a time before the first copy', async () => {
  const ctx = setupTest();

  await ctx.writeCopy();

  const restored = await restoreFile(ctx.file, '2020-01-01T00:00:00Z');

  expect(restored).toMatchObject({ kind: 'failed' });
  expect(readdirSync(ctx.disk)).not.toContain('game.db.restored');
});

test('it refuses the copy of another file', async () => {
  const ctx = setupTest();

  await ctx.writeCopy();

  const shape = { ...notesShape, applicationID: 1 };

  const restored = await restoreFile({ ...ctx.file, shape }, null);

  expect(restored).toStrictEqual({
    kind: 'failed',
    why: "The copy doesn't open as game.db: wrong-file",
  });
});
