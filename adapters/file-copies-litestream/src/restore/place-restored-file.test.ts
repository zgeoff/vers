import { expect, onTestFinished, test } from 'bun:test';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withFileLock } from '@zgeoff/std/with-file-lock';
import { buildFilePaths } from '../build-file-paths';
import { placeRestoredFile } from './place-restored-file';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'place-restored-file-'));
  const path = join(directory, 'game.db');
  const paths = buildFilePaths(path);

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  return {
    path,
    paths,
    writeRestored: (text: string, readyAtSeconds: number) => {
      const staged = `${path}.staged`;

      writeFileSync(staged, text);
      utimesSync(staged, readyAtSeconds, readyAtSeconds);
      renameSync(staged, paths.restored);
    },
  };
}

test('it puts the restored file in place with nothing of the old one', async () => {
  const ctx = setupTest();

  writeFileSync(ctx.path, 'old');
  writeFileSync(`${ctx.path}-wal`, 'old');

  ctx.writeRestored('restored', 1000);

  const placed = await placeRestoredFile({
    path: ctx.path,
    waitMs: 60_000,
    clock: { now: () => 1_060_000 },
  });

  expect(placed).toBeTrue();
  expect(readFileSync(ctx.path, 'utf8')).toBe('restored');
  expect(existsSync(`${ctx.path}-wal`)).toBeFalse();
});

test('it leaves a restored file that still waits', async () => {
  const ctx = setupTest();

  writeFileSync(ctx.path, 'old');

  ctx.writeRestored('restored', 1000);

  const placed = await placeRestoredFile({
    path: ctx.path,
    waitMs: 60_000,
    clock: { now: () => 1_059_999 },
  });

  expect(placed).toBeFalse();
  expect(readFileSync(ctx.path, 'utf8')).toBe('old');
});

test('it leaves a restored file that another restore is about to replace', async () => {
  const ctx = setupTest();

  writeFileSync(ctx.path, 'old');

  ctx.writeRestored('restored', 1000);

  const locked = await withFileLock(ctx.paths.lock, () =>
    placeRestoredFile({ path: ctx.path, waitMs: 0, clock: { now: () => 1_060_000 } }),
  );

  expect(locked).toStrictEqual({ kind: 'ran', value: false });
  expect(readFileSync(ctx.path, 'utf8')).toBe('old');
});
