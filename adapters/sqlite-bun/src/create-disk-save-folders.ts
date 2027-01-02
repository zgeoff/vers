import { mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { openSaveFolder } from './open-save-folder';

interface SaveFoldersParts {
  // holds a folder for each save
  readonly root: string;

  // keeps the name of the save that plays, in one atomic write
  readonly writeName: (name: string) => void;
}

// The folders for the saves of a completely offline game, on the disk.
export function createDiskSaveFolders(parts: SaveFoldersParts) {
  return {
    createEmpty: async () => {
      const path = join(parts.root, `save-${crypto.randomUUID()}`);

      await mkdir(path, { recursive: true });

      return openSaveFolder(path);
    },
    makeCurrent: (folder: Pick<ReturnType<typeof openSaveFolder>, 'name'>) => {
      parts.writeName(basename(folder.name));

      return Promise.resolve();
    },
  };
}
