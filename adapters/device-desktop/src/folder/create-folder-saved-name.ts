import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { readSavedJSON } from './read-saved-json';
import { writeWholeFile } from './write-whole-file';

interface FolderSavedName {
  // the first start names a save of its own
  readonly open: () => string;
  readonly write: (name: string) => void;

  // removes each save but this one, such as one that a load replaced
  readonly removeOthers: (name: string) => void;
}

const nameSchema = z.string().regex(/^save-[\w-]+$/u);

// Which of the folder's saves plays. One write changes it, so the next start opens the old save or
// the new one whole.
export function createFolderSavedName(folder: string): FolderSavedName {
  const path = join(folder, 'current.json');

  const write = (name: string) => {
    writeWholeFile(path, JSON.stringify(nameSchema.parse(name)));
  };

  return {
    write,
    open: () => {
      const saved = readSavedJSON(path, nameSchema);

      if (saved !== null) {
        return saved;
      }

      const name = `save-${crypto.randomUUID()}`;

      mkdirSync(join(folder, name), { recursive: true });
      write(name);

      return name;
    },
    removeOthers: (name) => {
      for (const entry of readdirSync(folder)) {
        if (nameSchema.safeParse(entry).success && entry !== name) {
          rmSync(join(folder, entry), { recursive: true, force: true });
        }
      }
    },
  };
}
