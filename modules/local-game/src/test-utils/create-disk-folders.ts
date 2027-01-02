import { mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { openSaveFolder } from '@vers/sqlite-bun';
import type { SaveFolders } from '../save';

// Save folders on the disk, under one parent folder. It remembers which one is current.
export function createDiskFolders(parent: string) {
  let current: string | null = null;

  const folders: SaveFolders = {
    createEmpty: async () => {
      await mkdir(parent, { recursive: true });

      const name = await mkdtemp(join(parent, 'save-'));

      return openSaveFolder(name);
    },
    makeCurrent: (folder) => {
      current = folder.name;

      return Promise.resolve();
    },
  };

  return { ...folders, openFolder: openSaveFolder, readCurrent: () => current };
}
