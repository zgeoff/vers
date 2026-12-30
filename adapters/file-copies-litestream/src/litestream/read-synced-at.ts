import { z } from 'zod';
import { buildFilePaths } from '../build-file-paths';
import type { ServerFile } from '../types';
import { runLitestream } from './run-litestream';

const syncedAtSchema = z.iso.datetime().transform((text) => Date.parse(text));
const databaseSchema = z.object({ last_sync_at: syncedAtSchema.optional() });
const listSchema = z.object({ databases: z.array(databaseSchema) });

// Litestream moves this time every second, idle or not, and stops moving it while uploads fail.
// Its own sync error counter stays at 0 then.
export async function readSyncedAt(
  file: Pick<ServerFile, 'litestream' | 'path'>,
): Promise<number | null> {
  const run = await runLitestream(file.litestream, [
    'list',
    '-json',
    '-socket',
    buildFilePaths(file.path).socket,
  ]);

  if (run.code !== 0) {
    return null;
  }

  return listSchema.parse(JSON.parse(run.stdout)).databases[0]?.last_sync_at ?? null;
}
