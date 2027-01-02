import { mkdir, open, rm } from 'node:fs/promises';
import { join } from 'node:path';

// Puts a save in the player's downloads, and answers with its path. It replaces no file there, as a
// browser doesn't.
export async function writeDownload(folder: string, file: Blob, nowMs: number): Promise<string> {
  const day = new Date(nowMs).toISOString().slice(0, 10);

  const bytes = await file.bytes();

  await mkdir(folder, { recursive: true });

  const opened = await openNewFile(join(folder, `vers-${day}`));

  try {
    await opened.file.writeFile(bytes);
  } catch (error) {
    // a full disk leaves a part of the save, which looks like a whole one
    await rm(opened.path, { force: true });

    throw error;
  } finally {
    await opened.file.close();
  }

  return opened.path;
}

// the first free name opens
async function openNewFile(start: string) {
  for (let copy = 1; ; copy += 1) {
    const suffix = copy === 1 ? '' : ` (${copy})`;
    const path = `${start}${suffix}.save`;

    try {
      return { path, file: await open(path, 'wx') };
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
        throw error;
      }
    }
  }
}
