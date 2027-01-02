import { join } from 'node:path';
import type { PlayPorts } from '@vers/device';
import { z } from 'zod';
import { readSavedJSON } from './read-saved-json';
import { writeWholeFile } from './write-whole-file';

interface SignIn {
  readonly accountID: string;
  readonly signInID: string;

  // true until the device has taken the account's avatars here
  readonly isNew: boolean;
}

interface FolderSession extends Pick<PlayPorts['session'], 'readSession'> {
  readonly read: () => SignIn | null;
  readonly write: (accountID: string | null) => void;

  // the device has asked for the avatars of this sign-in
  readonly markTaken: () => void;
}

const savedSchema = z.object({
  deviceID: z.string(),
  signIn: z.object({ accountID: z.string(), signInID: z.string(), isNew: z.boolean() }).nullable(),
});

// Who is signed in, in a file beside the save. It is known with no connection, and holds no token.
export function createFolderSession(folder: string): FolderSession {
  const path = join(folder, 'session.json');
  let saved = readSavedJSON(path, savedSchema);

  const write = (signIn: SignIn | null) => {
    saved = { deviceID: saved?.deviceID ?? crypto.randomUUID(), signIn };

    writeWholeFile(path, JSON.stringify(saved));

    return saved;
  };

  return {
    readSession: () => {
      const own = saved?.signIn;

      if (!saved || !own) {
        return Promise.resolve(null);
      }

      return Promise.resolve({
        accountID: own.accountID,
        deviceID: saved.deviceID,
        isCurrent: () => saved?.signIn?.signInID === own.signInID,
      });
    },
    read: () => saved?.signIn ?? null,
    write: (accountID) => {
      if (accountID === null) {
        write(null);
      } else {
        write({ accountID, signInID: crypto.randomUUID(), isNew: true });
      }
    },
    markTaken: () => {
      if (saved?.signIn) {
        write({ ...saved.signIn, isNew: false });
      }
    },
  };
}
