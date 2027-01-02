import { join } from 'node:path';
import { z } from 'zod';
import { readSavedJSON } from './read-saved-json';
import { writeWholeFile } from './write-whole-file';

interface FolderSettings {
  readonly readAll: () => Readonly<Record<string, string>>;
  readonly getItem: (key: string) => string | null;

  // null removes it
  readonly write: (key: string, value: string | null) => void;
}

const settingsSchema = z.record(z.string(), z.string());

// What the page remembers between two starts, such as the avatar that was chosen last.
export function createFolderSettings(folder: string): FolderSettings {
  const path = join(folder, 'settings.json');

  let saved = new Map(Object.entries(readSavedJSON(path, settingsSchema) ?? {}));

  return {
    readAll: () => Object.fromEntries(saved),
    getItem: (key) => saved.get(key) ?? null,
    write: (key, value) => {
      const next = new Map(saved);

      if (value === null) {
        next.delete(key);
      } else {
        next.set(key, value);
      }

      writeWholeFile(path, JSON.stringify(Object.fromEntries(next)));

      // a write that fails changes nothing here either, as at the next start
      saved = next;
    },
  };
}
