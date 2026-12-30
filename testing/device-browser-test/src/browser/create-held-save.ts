import type { PlayStore } from '@vers/device';
import { openBrowserPlayStore } from '@vers/device-browser';
import type { ClosedStore, HeldSave } from '../types';
import { buildSignIn } from './build-sign-in';
import { holdPut } from './hold-put';
import { readDatabase } from './read-database';
import { readFailure } from './read-failure';
import { upgradeDatabase } from './upgrade-database';

interface StartedSave {
  readonly store: PlayStore;
  readonly close: () => void;
  readonly answer: ReturnType<PlayStore['writeSignIn']>;
  readonly connection: IDBDatabase;
}

export function createHeldSave() {
  const closed: Array<string> = [];
  const reported = Promise.withResolvers<null>();
  let started: StartedSave | null = null;
  let upgrade: Promise<string | null> = Promise.resolve(null);

  const getStarted = () => {
    if (!started) {
      throw new Error('Start a held save first');
    }

    return started;
  };

  const readClosed = async (): Promise<ClosedStore> => {
    const save = getStarted();

    const answer = await save.answer;
    const later = await save.store.writeSignIn(buildSignIn(3));
    const read = await readFailure(save.store.readAccount('owner'));

    return { closed, answer: answer.kind, later: later.kind, read };
  };

  return {
    start: async (name: string, index: number): Promise<HeldSave> => {
      const opened = await openBrowserPlayStore(name, (reason) => {
        closed.push(reason);
        reported.resolve(null);
      });

      const store = opened.store;

      await store.writeSignIn(buildSignIn(1));

      const before = await readDatabase(name);

      const holding = holdPut(index);
      const answer = store.writeSignIn(buildSignIn(2));

      const held = await holding;

      started = { store, close: opened.close, answer, connection: held.connection };

      return { before, uncommitted: held.accounts };
    },
    close: () => {
      getStarted().close();
    },
    replace: async (name: string) => {
      // The upgrade itself waits for the held save, so only the store's report shows that it began
      upgrade = readFailure(upgradeDatabase(name));

      await reported.promise;
    },
    readLoss: async () => {
      await reported.promise;

      return readClosed();
    },
    readLateLoss: async () => {
      const save = getStarted();

      await save.answer;
      await upgrade;

      // The IndexedDB standard sends the close event of a forced close even when the page has closed
      // the connection. Chromium 156 leaves it out, so this sends it.
      save.connection.dispatchEvent(new Event('close'));

      return readClosed();
    },
  };
}
