import { createDeviceHost } from '@vers/device';
import {
  createBrowserLock,
  createBrowserRulesFiles,
  createBrowserSession,
  createBrowserWakes,
  openBrowserPlayStore,
} from '@vers/device-browser';
import { acceptPages, serveDevice } from '@vers/link-worker';
import { startControl } from '../start-control';
import { SAVE } from './constants';
import { importRules } from './import-rules';
import { setFaults } from './set-faults';

const pages = acceptPages(globalThis, navigator.locks);
const session = createBrowserSession(SAVE);

const side = await startControl(location.origin, async () => {
  const signedIn = await session.readSession();

  return signedIn?.accountID ?? null;
});

setFaults(side.readControl);

// a worker whose save is gone can play no more, so its pages connect to a new one
const opened = await openBrowserPlayStore(SAVE, () => {
  globalThis.close();
});

const host = createDeviceHost({
  ...side.ports,
  session,
  store: opened.store,
  writer: createBrowserLock(`${SAVE}-writer`, navigator.locks),
  rulesFiles: createBrowserRulesFiles({ name: SAVE, importRules, readSource }),
  wakes: createBrowserWakes(globalThis),
});

pages.start((port) => {
  serveDevice(port, host.openPage());
});

await host.run(new AbortController().signal);

async function readSource(fileHash: string) {
  const answer = await side.ports.game.readRulesFile({ fileHash });

  return answer.kind === 'answered' ? answer.value.source : null;
}
