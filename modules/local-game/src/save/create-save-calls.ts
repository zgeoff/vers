import { z } from 'zod';
import { loadSave } from './load-save';
import { makeCopy } from './make-copy';
import type { SavedFile } from './types';

type LoadParts = Parameters<typeof loadSave>[0];

interface SaveCallsParts extends LoadParts {
  // the files of the save that plays
  readonly files: { readonly readBytes: (name: string) => Uint8Array };
}

const bytes = z.instanceof(Uint8Array);
const file = z.instanceof(Blob);

// What the device asks the game about the save itself, each with one value.
export function createSaveCalls(parts: SaveCallsParts) {
  const readFile = (name: SavedFile['name']): SavedFile => ({
    name,
    bytes: Uint8Array.from(parts.files.readBytes(name)),
  });

  return {
    // the device has read the features by now, so no quest in them is ahead of the game
    makeCopy: (sent: unknown) =>
      makeCopy(parts, [
        { name: 'features.db', bytes: Uint8Array.from(bytes.parse(sent)) },
        readFile('game.db'),
        readFile('save.db'),
      ]),
    loadSave: (sent: unknown) => loadSave(parts, file.parse(sent)),
  };
}
