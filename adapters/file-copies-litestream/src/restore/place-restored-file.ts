import { rename, rm, stat } from 'node:fs/promises';
import { withFileLock } from '@zgeoff/std/with-file-lock';
import { buildFilePaths } from '../build-file-paths';
import type { ServerFile } from '../types';

// Returns false while the restored file still waits, or while another restore is about to replace it.
export async function placeRestoredFile(
  file: Pick<ServerFile, 'clock' | 'path' | 'waitMs'>,
): Promise<boolean> {
  const paths = buildFilePaths(file.path);

  const locked = await withFileLock(paths.lock, async () => {
    const status = await stat(paths.restored);

    if (file.clock.now() < status.mtimeMs + file.waitMs) {
      return false;
    }

    // the restored file moves last, so a crash before that repeats the whole step
    for (const leftover of paths.leftovers) {
      await rm(leftover, { force: true, recursive: true });
    }

    await rename(paths.restored, file.path);

    return true;
  });

  return locked.kind === 'ran' && locked.value;
}
