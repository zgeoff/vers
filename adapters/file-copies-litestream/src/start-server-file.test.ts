import { expect, onTestFinished, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBunEngine } from '@vers/sqlite-bun';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { readSyncedAt } from './litestream/read-synced-at';
import { runLitestream } from './litestream/run-litestream';
import { restoreFile } from './restore/restore-file';
import { startServerFile } from './start-server-file';
import { notesShape } from './test-utils/notes-shape';
import { readTestLitestream } from './test-utils/read-test-litestream';

function setupTest() {
  const command = `${process.execPath} ${join(import.meta.dir, 'test-utils/note-service.ts')}`;
  const directory = mkdtempSync(join(tmpdir(), 'server-file-'));
  const disk = join(directory, 'disk');
  const path = join(disk, 'game.db');

  mkdirSync(disk);

  const file = {
    shape: notesShape,
    openEngine: openBunEngine,
    path,
    waitMs: 0,
    litestream: readTestLitestream(path, join(directory, 'copies')),
    clock: systemClock,
  };

  const running: Array<{ readonly stop: () => Promise<number> }> = [];

  onTestFinished(async () => {
    await Promise.all(running.map((service) => service.stop()));

    rmSync(directory, { recursive: true, force: true });
  });

  return {
    command,
    disk,
    file,
    start: (waitMs = 0) => {
      const controller = new AbortController();

      const ended = startServerFile({ ...file, waitMs }, command, controller.signal);

      const service = {
        ended,
        stop: () => {
          controller.abort();

          return ended;
        },
      };

      running.push(service);

      return service;
    },
    writeNote: async () => {
      const inbox = `${path}.inbox`;

      writeFileSync(inbox, '');

      await waitFor(() => {
        expect(existsSync(inbox)).toBeFalse();
      });
    },
    waitForCopy: async () => {
      const args = ['sync', '-wait', '-socket', `${path}.sock`, path];

      await waitFor(
        async () => {
          const run = await runLitestream(file.litestream, args);

          expect(run.code).toBe(0);
        },
        { timeoutMs: 4000 },
      );
    },
    readNotes: () => {
      const engine = openBunEngine(path);

      try {
        return engine
          .all('SELECT state FROM notes_kept ORDER BY id', [])
          .map((row) => row['state']);
      } finally {
        engine.close();
      }
    },
  };
}

test('it brings back the file of a lost disk, and ends what a restore ends', async () => {
  const ctx = setupTest();
  const first = ctx.start();

  await ctx.writeNote();
  await ctx.writeNote();
  await ctx.waitForCopy();
  await first.stop();

  rmSync(ctx.disk, { recursive: true });
  mkdirSync(ctx.disk);

  ctx.start();

  await ctx.writeNote();

  expect(ctx.readNotes()).toStrictEqual(['ended', 'ended', 'open']);
});

test('it puts a restored copy in place of the file while the service runs', async () => {
  const ctx = setupTest();
  const service = ctx.start();

  await ctx.writeNote();
  await ctx.waitForCopy();

  const restored = await restoreFile(ctx.file, null);

  await waitFor(
    () => {
      expect(existsSync(`${ctx.file.path}.restored`)).toBeFalse();
    },
    { timeoutMs: 4000 },
  );

  await ctx.writeNote();

  const code = await service.stop();

  expect(code).toBe(0);
  expect(restored).toMatchObject({ kind: 'restored' });
  expect(ctx.readNotes()).toStrictEqual(['ended', 'open']);
});

test('it copies what follows a restore to an earlier time', async () => {
  const ctx = setupTest();
  const first = ctx.start();

  await ctx.writeNote();
  await ctx.waitForCopy();

  const at = new Date().toISOString();

  // two, so that a copy from before the restore has more notes than one from after it
  await ctx.writeNote();
  await ctx.writeNote();
  await ctx.waitForCopy();
  await first.stop();

  await restoreFile(ctx.file, at);

  const second = ctx.start();

  await ctx.writeNote();
  await ctx.waitForCopy();
  await second.stop();

  rmSync(ctx.disk, { recursive: true });
  mkdirSync(ctx.disk);

  ctx.start();

  await ctx.writeNote();

  expect(ctx.readNotes()).toStrictEqual(['ended', 'ended', 'open']);
});

test('it tells when the file last matched its copy', async () => {
  const ctx = setupTest();

  ctx.start();

  await ctx.writeNote();

  const writtenAtMs = Date.now();

  await ctx.waitForCopy();

  const syncedAtMs = await readSyncedAt({ path: ctx.file.path });

  expect(syncedAtMs).toBeWithin(writtenAtMs, Date.now() + 1);
});

test('it refuses to start on an empty file when the copies cannot be read', async () => {
  const ctx = setupTest();

  const litestream = {
    ...ctx.file.litestream,
    env: { ...ctx.file.litestream.env, COPIES_URL: 'unknown://copies' },
  };

  const code = await startServerFile(
    { ...ctx.file, litestream },
    ctx.command,
    new AbortController().signal,
  );

  expect(code).toBe(1);
  expect(readdirSync(ctx.disk)).not.toContain('game.db');
});

test('it keeps the service down for the wait after a restore', async () => {
  const ctx = setupTest();
  const first = ctx.start();

  await ctx.writeNote();
  await ctx.waitForCopy();
  await first.stop();

  rmSync(ctx.disk, { recursive: true });
  mkdirSync(ctx.disk);

  const second = ctx.start(60_000);

  await waitFor(() => {
    expect(existsSync(`${ctx.file.path}.restored`)).toBeTrue();
  });

  const code = await second.stop();

  expect({ code, started: existsSync(ctx.file.path) }).toStrictEqual({
    code: 0,
    started: false,
  });
});

test('it fails when the service crashes', async () => {
  const ctx = setupTest();
  const service = ctx.start();

  await ctx.writeNote();

  writeFileSync(`${ctx.file.path}.crash`, '');

  const code = await service.ended;

  expect(code).toBe(1);
});
