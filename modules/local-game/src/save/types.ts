import type { Files } from '../types';

export type SavedName = 'features.db' | 'game.db' | 'save.db';

export interface SavedFile {
  readonly name: SavedName;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

// one save's own folder, in the browser's storage or on the disk
export interface SaveFolder {
  readonly name: string;
  readonly files: Files & {
    // the whole file, between transactions
    readonly readBytes: (name: string) => Uint8Array;

    // before the file is open
    readonly writeBytes: (name: string, bytes: Uint8Array) => void;
  };

  // closes what is open, so that another worker can open the folder
  readonly close: () => void;
  readonly remove: () => Promise<void>;
}

export interface SaveFolders {
  // a folder that was never used
  readonly createEmpty: () => Promise<SaveFolder>;

  // makes the folder the save that plays from the next start, in one atomic write
  readonly makeCurrent: (folder: SaveFolder) => Promise<void>;
}
