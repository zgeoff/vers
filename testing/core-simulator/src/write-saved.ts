import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Saves steps as a test of their own, and never over another.
export async function writeSaved(root: string, name: string, file: object, slow: boolean) {
  const suite = slow ? 'slow' : 'ordinary';
  const folder = join(root, 'saved', suite);

  await mkdir(folder, { recursive: true });

  const path = join(folder, `${name}.json`);

  await writeFile(path, `${JSON.stringify(file, null, 2)}\n`, { flag: 'wx' });

  return path;
}
