import { createDeviceHost, createRulesSource } from '@vers/device';
import {
  createBrowserLock,
  createBrowserRulesFiles,
  createBrowserSession,
  createBrowserWakes,
  openBrowserPlayStore,
} from '@vers/device-browser';
import { acceptPages, serveDevice } from '@vers/link-worker';
import { importRules } from '@vers/web/import-rules';
import { startControl } from '../start-control';
import { SAVE } from './constants';
import { setFaults } from './set-faults';

const pages = acceptPages(globalThis, navigator.locks);

const side = await startControl(location.origin, createBrowserSession(SAVE));

setFaults(side.readControl);

// a worker whose save is gone can play no more, so its pages connect to a new one
const opened = await openBrowserPlayStore(SAVE, () => {
  globalThis.close();
});

const host = createDeviceHost({
  ...side.ports,
  store: opened.store,
  writer: createBrowserLock(`${SAVE}-writer`, navigator.locks),
  rulesFiles: createBrowserRulesFiles({
    name: SAVE,
    importRules,
    readSource: createRulesSource(side.ports),
  }),
  wakes: createBrowserWakes(globalThis),
});

pages.start((port) => {
  serveDevice(port, { ...host.openPage(), server: side.ports.server });
});

await host.run(new AbortController().signal);
