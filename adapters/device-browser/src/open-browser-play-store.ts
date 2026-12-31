import type { PlayStore } from '@vers/device';
import { createPlayStore } from '@vers/device/storage';
import { openDB } from 'idb';
import { TABLES } from './constants';
import { createBrowserStorage } from './create-browser-storage';
import type { PlaySchema } from './types';

interface BrowserPlayStore {
  readonly store: PlayStore;
  readonly close: () => void;
}

type ClosedReason = 'lost' | 'replaced';

export async function openBrowserPlayStore(
  name: string,
  onClosed: (reason: ClosedReason) => void,
  playFormat?: number,
): Promise<BrowserPlayStore> {
  let isClosed = false;

  const reportClosed = (reason: ClosedReason) => {
    if (isClosed) {
      return;
    }

    isClosed = true;

    onClosed(reason);
  };

  const database = await openDB<PlaySchema>(name, 1, {
    upgrade: (opened) => {
      for (const table of TABLES) {
        opened.createObjectStore(table, { keyPath: 'id' });
      }
    },
    blocking: () => {
      database.close();

      reportClosed('replaced');
    },
    terminated: () => {
      reportClosed('lost');
    },
  });

  return {
    store: createPlayStore(createBrowserStorage(database), playFormat),
    close: () => {
      isClosed = true;

      database.close();
    },
  };
}
