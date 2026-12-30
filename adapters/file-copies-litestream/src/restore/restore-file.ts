import { existsSync } from 'node:fs';
import { rename, rm, utimes } from 'node:fs/promises';
import { openRestoredFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { z } from 'zod';
import { buildFilePaths } from '../build-file-paths';
import { runLitestream } from '../litestream/run-litestream';
import type { Restored, ServerFile } from '../types';

const summarySchema = z.object({ txid: z.string() });

const copiesSchema = z.array(
  z.object({
    max_txid: z.string(),
    timestamp: z.iso.datetime().transform((text) => Date.parse(text)),
  }),
);

export async function restoreFile(file: ServerFile, at: string | null): Promise<Restored> {
  const paths = buildFilePaths(file.path);
  const config = ['-config', file.litestream.config];

  for (const suffix of ['', '-wal', '-shm']) {
    await rm(`${paths.checking}${suffix}`, { force: true });
  }

  // With a time, -if-replica-exists reports success for a time before the first copy, and restores
  // nothing.
  const moment = at === null ? ['-if-replica-exists'] : ['-timestamp', at];

  const run = await runLitestream(file.litestream, [
    'restore',
    ...config,
    '-json',
    '-integrity-check',
    'full',
    ...moment,
    '-o',
    paths.checking,
    file.path,
  ]);

  if (run.code !== 0) {
    return { kind: 'failed', why: run.stderr.trim() };
  }

  if (!existsSync(paths.checking)) {
    return { kind: 'no-copy' };
  }

  const summary = summarySchema.parse(JSON.parse(run.stdout));

  const copies = await runLitestream(file.litestream, [
    'ltx',
    ...config,
    '-level',
    'all',
    '-json',
    file.path,
  ]);

  if (copies.code !== 0) {
    return { kind: 'failed', why: copies.stderr.trim() };
  }

  const times = copiesSchema
    .parse(JSON.parse(copies.stdout))
    .filter((copy) => copy.max_txid === summary.txid)
    .map((copy) => copy.timestamp);

  if (times.length === 0) {
    return { kind: 'failed', why: 'The copy was merged into a newer one. Run the restore again.' };
  }

  const nowMs = file.clock.now();
  const copiedAtMs = Math.min(...times);
  const lostMs = Math.max(0, nowMs - copiedAtMs);
  const engine = openBunEngine(paths.checking);
  const opened = openRestoredFile(engine, file.shape, { copiedAtMs, lostMs });

  if (opened.kind !== 'opened') {
    return { kind: 'failed', why: `The copy doesn't open as ${file.shape.name}: ${opened.kind}` };
  }

  engine.all('PRAGMA wal_checkpoint(TRUNCATE)', []);
  opened.file.close();

  // The next start counts the wait from this time, so a restart can't skip it.
  await utimes(paths.checking, nowMs / 1000, nowMs / 1000);
  await rename(paths.checking, paths.restored);

  return { kind: 'restored', copiedAtMs, lostMs, startsAtMs: nowMs + file.waitMs };
}
