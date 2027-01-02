import { openBrowserFiles } from './open-browser-files';
import type { BrowserFiles } from './types';

interface SavedFolder {
  readonly name: string;
}

interface SaveFoldersParts {
  // what the name of each save starts with
  readonly root: string;

  // keeps the name of the save that plays, in one atomic write
  readonly writeName: (name: string) => Promise<void>;
}

// The browser's folders for the saves of a completely offline game. Each save keeps the features
// apart, because a folder serves one worker at a time.
export function createBrowserSaveFolders(parts: SaveFoldersParts) {
  return {
    createEmpty: async () => {
      const name = `${parts.root}-${crypto.randomUUID()}`;

      const game = await openBrowserFiles(`${name}/game`);
      const features = await openBrowserFiles(`${name}/features`);

      const pick = (file: string): BrowserFiles => (file === 'features.db' ? features : game);
      let isOpen = true;

      const close = () => {
        if (isOpen) {
          isOpen = false;

          game.close();
          features.close();
        }
      };

      return {
        name,
        files: {
          open: (file: string) => pick(file).open(file),
          readBytes: (file: string) => pick(file).readBytes(file),
          writeBytes: (file: string, bytes: Uint8Array) => {
            pick(file).writeBytes(file, bytes);
          },
        },
        close,
        remove: async () => {
          close();

          const storage = await navigator.storage.getDirectory();

          await storage.removeEntry(name, { recursive: true });
        },
      };
    },
    makeCurrent: (folder: SavedFolder) => parts.writeName(folder.name),
  };
}
