import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProcessHome } from '../types';
import { openClockFile } from './open-clock-file';

// a timer reaches its process over a pipe, and the next one comes back the same way
const SETTLE_MS = 2;

// A folder for the files of one world's services, and what its clock needs to share the time with them.
export async function openProcessHome(seed: number) {
  const folder = await mkdtemp(join(tmpdir(), 'vers-world-'));

  const clockPath = join(folder, 'clock');
  const file = openClockFile(clockPath, 'write');
  const home: ProcessHome = { folder, clockPath, seed };

  return {
    home,
    clock: { writeTime: file.write, settle: () => Bun.sleep(SETTLE_MS) },
    async stop() {
      file.close();

      await rm(folder, { recursive: true, force: true });
    },
  };
}
