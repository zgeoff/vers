import { openBrowserPlayStore } from '@vers/device-browser';
import type { ClosedStore } from '../types';
import { buildSignIn } from './build-sign-in';
import { interceptPut } from './intercept-put';
import { readFailure } from './read-failure';
import { upgradeDatabase } from './upgrade-database';

// The owner closes its store with a save under way, and a newer build then upgrades the database.
export async function runOwnerClose(): Promise<ClosedStore> {
  const name = `closed-${crypto.randomUUID()}`;
  const closed: Array<string> = [];

  const opened = await openBrowserPlayStore(name, (reason) => {
    closed.push(reason);
  });

  const store = opened.store;
  const underWay = Promise.withResolvers<null>();

  interceptPut(0, (table, row) => {
    underWay.resolve(null);

    return table.put(row);
  });

  const saving = store.writeSignIn(buildSignIn(1));

  await underWay.promise;

  opened.close();

  await upgradeDatabase(name);

  const answer = await saving;
  const later = await store.writeSignIn(buildSignIn(2));
  const read = await readFailure(store.readAccount('owner'));

  return { closed, answer: answer.kind, later: later.kind, read };
}
