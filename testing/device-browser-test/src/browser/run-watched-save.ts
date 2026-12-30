import { openBrowserPlayStore } from '@vers/device-browser';
import { buildSignIn } from './build-sign-in';
import { interceptPut } from './intercept-put';

// Answers with the table of each put that a second sign-in makes, in order.
export async function runWatchedSave(): Promise<ReadonlyArray<string>> {
  const tables: Array<string> = [];

  const opened = await openBrowserPlayStore(`watched-${crypto.randomUUID()}`, () => {});

  await opened.store.writeSignIn(buildSignIn(1));

  const watchPut = () =>
    interceptPut(0, (store, row) => {
      tables.push(store.name);

      const request = store.put(row);

      stopWatching = watchPut();

      return request;
    });

  let stopWatching = watchPut();

  await opened.store.writeSignIn(buildSignIn(2));

  stopWatching();

  opened.close();

  return tables;
}
