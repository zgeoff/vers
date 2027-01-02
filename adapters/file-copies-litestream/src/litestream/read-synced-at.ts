import { z } from 'zod';
import { buildFilePaths } from '../build-file-paths';
import type { ServerFile } from '../types';

const ANSWER_LIMIT_MS = 5000;
const syncedAtSchema = z.iso.datetime().transform((text) => Date.parse(text));
const databaseSchema = z.object({ last_sync_at: syncedAtSchema.optional() });
const listSchema = z.object({ databases: z.array(databaseSchema) });

// Litestream moves this time every second, idle or not, and stops moving it while uploads fail. Its
// own sync error counter stays at 0 then. `litestream list` gives the same answer, but each run loads
// the whole program a second time, on a machine with little memory to spare.
export async function readSyncedAt(file: Pick<ServerFile, 'path'>): Promise<number | null> {
  const response = await fetch('http://localhost/list', {
    unix: buildFilePaths(file.path).socket,
    signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
  });

  if (!response.ok) {
    throw new Error(`Litestream answered ${response.status}`);
  }

  const listed: unknown = await response.json();

  return listSchema.parse(listed).databases[0]?.last_sync_at ?? null;
}
