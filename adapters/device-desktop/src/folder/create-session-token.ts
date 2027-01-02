import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { readSavedJSON } from './read-saved-json';
import { writeWholeFile } from './write-whole-file';

interface KeychainEntry {
  readonly service: string;
  readonly name: string;
}

interface Keychain {
  readonly get: (entry: KeychainEntry) => Promise<string | null>;
  readonly set: (entry: KeychainEntry & { readonly value: string }) => Promise<void>;
  readonly delete: (entry: KeychainEntry) => Promise<boolean>;
}

interface SessionToken {
  readonly read: () => Promise<string | null>;
  readonly write: (token: string | null) => Promise<void>;
}

interface SessionTokenParts {
  readonly folder: string;
  readonly keychain: Keychain;

  // the site that the session is for
  readonly site: string;
}

const tokenSchema = z.string().min(1);

// The app's session, in the system's keychain. Many a Linux has none that runs, and the player stays
// signed in there through a file that no other user of the computer can read.
export function createSessionToken(parts: SessionTokenParts): SessionToken {
  const entry = { service: 'com.versidle.desktop', name: parts.site };
  const path = join(parts.folder, 'token.json');

  // asked once, because a keychain can show the player a question for each read
  let known: Promise<string | null> | null = null;

  const readSaved = async () => {
    const fromFile = readSavedJSON(path, tokenSchema);

    if (fromFile !== null) {
      return fromFile;
    }

    try {
      return await parts.keychain.get(entry);
    } catch {
      return null;
    }
  };

  const removeFromKeychain = async () => {
    try {
      await parts.keychain.delete(entry);
    } catch {
      // with no keychain there is nothing in it
    }
  };

  return {
    read: () => {
      known ??= readSaved();

      return known;
    },
    write: async (token) => {
      if (token === null) {
        known = Promise.resolve(null);

        rmSync(path, { force: true });

        await removeFromKeychain();

        return;
      }

      try {
        await parts.keychain.set({ ...entry, value: token });

        rmSync(path, { force: true });
      } catch {
        writeWholeFile(path, JSON.stringify(token));
      }

      // a log-out while the keychain asks the player still ends the older session
      known = Promise.resolve(token);
    },
  };
}
