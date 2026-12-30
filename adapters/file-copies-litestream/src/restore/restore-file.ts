import { rename, rm, utimes } from 'node:fs/promises';
import { openRestoredFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { withFileLock } from '@zgeoff/std/with-file-lock';
import { z } from 'zod';
import { buildFilePaths } from '../build-file-paths';
import { runLitestream } from '../litestream/run-litestream';
import type { Restored, ServerFile } from '../types';

export async function restoreFile(file: ServerFile, at: string | null): Promise<Restored> {
  const locked = await withFileLock(buildFilePaths(file.path).lock, () =>
    writeRestoredFile(file, at),
  );

  return locked.kind === 'busy'
    ? { kind: 'failed', why: 'Another restore of this file is running. Wait for it to end.' }
    : locked.value;
}

const copiesSchema = z.array(z.unknown());
const timestampSchema = z.iso.datetime().transform((text) => Date.parse(text));
const plannedCopySchema = z.object({ timestamp: timestampSchema });
const planSchema = z.object({ max_txid: z.string(), files: z.array(plannedCopySchema) });

// Litestream reads when each change was written only for a restore to a time. Otherwise it gives the
// time of the upload, which is later after an outage.
const NEWEST = '9999-01-01T00:00:00Z';

async function writeRestoredFile(file: ServerFile, at: string | null): Promise<Restored> {
  const paths = buildFilePaths(file.path);
  const config = ['-config', file.litestream.config];

  for (const suffix of ['', '-wal', '-shm']) {
    await rm(`${paths.checking}${suffix}`, { force: true });
  }

  // Only an empty bucket means no copy. Litestream's -if-replica-exists also passes over a broken one.
  const listed = await runLitestream(file.litestream, [
    'ltx',
    ...config,
    '-level',
    'all',
    '-json',
    file.path,
  ]);

  if (listed.code !== 0) {
    return { kind: 'failed', why: listed.stderr.trim() };
  }

  if (copiesSchema.parse(JSON.parse(listed.stdout)).length === 0) {
    return { kind: 'no-copy' };
  }

  const planned = await runLitestream(file.litestream, [
    'restore',
    ...config,
    '-json',
    '-dry-run',
    '-timestamp',
    at ?? NEWEST,
    file.path,
  ]);

  if (planned.code !== 0) {
    return { kind: 'failed', why: planned.stderr.trim() };
  }

  const plan = planSchema.parse(JSON.parse(planned.stdout));

  const run = await runLitestream(file.litestream, [
    'restore',
    ...config,
    '-integrity-check',
    'full',
    '-txid',
    plan.max_txid,
    '-o',
    paths.checking,
    file.path,
  ]);

  if (run.code !== 0) {
    return { kind: 'failed', why: run.stderr.trim() };
  }

  const copiedAtMs = Math.max(...plan.files.map((copy) => copy.timestamp));
  const lostMs = Math.max(0, file.clock.now() - copiedAtMs);
  const engine = openBunEngine(paths.checking);
  const opened = openRestoredFile(engine, file.shape, { copiedAtMs, lostMs });

  if (opened.kind !== 'opened') {
    return { kind: 'failed', why: `The copy doesn't open as ${file.shape.name}: ${opened.kind}` };
  }

  engine.all('PRAGMA wal_checkpoint(TRUNCATE)', []);
  opened.file.close();

  // The next start counts the wait from this time, so a restart can't skip it.
  const readyAtMs = file.clock.now();

  await utimes(paths.checking, readyAtMs / 1000, readyAtMs / 1000);
  await rename(paths.checking, paths.restored);

  return { kind: 'restored', copiedAtMs, lostMs, startsAtMs: readyAtMs + file.waitMs };
}
