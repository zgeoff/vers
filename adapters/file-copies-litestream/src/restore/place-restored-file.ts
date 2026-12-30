import { rename, rm } from 'node:fs/promises';
import { buildFilePaths } from '../build-file-paths';

export async function placeRestoredFile(path: string): Promise<void> {
  const paths = buildFilePaths(path);

  // the restored file moves last, so a crash before that repeats the whole step
  for (const leftover of paths.leftovers) {
    await rm(leftover, { force: true, recursive: true });
  }

  await rename(paths.restored, path);
}
