import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProcessHome } from '../types';
import { openClockFile } from './open-clock-file';

// A folder for the files of one world's services, and what its clock needs to share the time with them.
export async function openProcessHome(seed: number) {
  const folder = await mkdtemp(join(tmpdir(), 'vers-world-'));

  const clockPath = join(folder, 'clock');
  const file = openClockFile(clockPath, 'write');

  const working = new Set<Promise<void>>();

  const track = (work: Promise<void>) => {
    working.add(work);
  };

  const home: ProcessHome = { folder, clockPath, seed, track };

  const settle = async () => {
    const current = [...working];

    await Promise.all(current);

    for (const work of current) {
      working.delete(work);
    }
  };

  return {
    home,
    clock: { writeTime: file.write, settle },
    async stop() {
      file.close();

      await rm(folder, { recursive: true, force: true });
    },
  };
}
