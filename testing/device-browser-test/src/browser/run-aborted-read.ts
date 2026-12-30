import { openBrowserPlayStore } from '@vers/device-browser';
import type { AbortedRead } from '../types';
import { buildSignIn } from './build-sign-in';
import { readDatabase } from './read-database';
import { readFailure } from './read-failure';

export async function runAbortedRead(): Promise<AbortedRead> {
  const name = `aborted-read-${crypto.randomUUID()}`;
  const unhandled: Array<string> = [];

  globalThis.addEventListener('unhandledrejection', (event) => {
    const reason: unknown = event instanceof PromiseRejectionEvent ? event.reason : event.type;

    unhandled.push(String(reason));
  });

  const opened = await openBrowserPlayStore(name, () => {});

  await opened.store.writeSignIn(buildSignIn(1));

  abortNextTransaction();

  const failure = await readFailure(opened.store.readAccount('owner'));
  const account = await opened.store.readAccount('owner');

  // The browser reports an unhandled rejection in a later task, and this read takes several
  await readDatabase(name);

  opened.close();

  return { failure, unhandled, signInNumber: account?.signInNumber };
}

function abortNextTransaction() {
  const prototype = IDBDatabase.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, 'transaction');

  if (!original) {
    throw new Error('This browser has no IDBDatabase.transaction');
  }

  Object.defineProperty(prototype, 'transaction', {
    ...original,
    value(this: IDBDatabase, ...input: Parameters<IDBDatabase['transaction']>) {
      Object.defineProperty(prototype, 'transaction', original);

      const tx = this.transaction(...input);

      queueMicrotask(() => {
        tx.abort();
      });

      return tx;
    },
  });
}
