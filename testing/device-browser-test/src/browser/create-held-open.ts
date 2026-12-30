import { openBrowserPlayStore } from '@vers/device-browser';
import type { LostOpen } from '../types';
import { holdUpgrade } from './hold-upgrade';
import { readFailure } from './read-failure';

export function createHeldOpen() {
  const opened: Array<string> = [];
  const closed: Array<string> = [];
  let failure: Promise<string | null> = Promise.resolve(null);

  return {
    start: async (name: string) => {
      watchOpens(opened);

      const held = holdUpgrade();

      failure = readFailure(
        openBrowserPlayStore(name, (reason) => {
          closed.push(reason);
        }),
      );

      await held;
    },
    readLoss: async (name: string): Promise<LostOpen> => ({
      failure: await failure,
      opens: opened.filter((openedName) => openedName === name).length,
      closed,
    }),
  };
}

function watchOpens(opened: Array<string>) {
  const prototype = IDBFactory.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, 'open');
  const open: unknown = original?.value;

  if (!original || typeof open !== 'function') {
    throw new Error('This browser has no IDBFactory.open');
  }

  Object.defineProperty(prototype, 'open', {
    ...original,
    value(this: IDBFactory, ...input: Parameters<IDBFactory['open']>) {
      opened.push(input[0]);

      const request: unknown = Reflect.apply(open, this, input);

      return request;
    },
  });
}
