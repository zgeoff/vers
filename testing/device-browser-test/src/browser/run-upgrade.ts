import { openBrowserPlayStore } from '@vers/device-browser';
import type { Upgrade } from '../types';
import { buildSignIn } from './build-sign-in';
import { readDatabase } from './read-database';
import { readFailure } from './read-failure';
import { upgradeDatabase } from './upgrade-database';

// Opens the next version of a database that this build still has open, with a save under way.
export async function runUpgrade(): Promise<Upgrade> {
  const name = `upgrade-${crypto.randomUUID()}`;
  const closed: Array<string> = [];

  const opened = await openBrowserPlayStore(name, (reason) => {
    closed.push(reason);
  });

  const store = opened.store;

  await store.writeSignIn(buildSignIn(1));

  const saving = store.writeSignIn(buildSignIn(2));

  await upgradeDatabase(name);

  const answer = await saving;
  const later = await store.writeSignIn(buildSignIn(3));
  const read = await readFailure(store.readAccount('owner'));
  const reopened = await readFailure(openBrowserPlayStore(name, () => {}));
  const contents = await readDatabase(name);

  return { closed, answer: answer.kind, later: later.kind, read, reopened, contents };
}
