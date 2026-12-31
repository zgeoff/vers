// first so it runs before any imported module builds a schema
import '@vers/utils/disable-zod-jit';
import { createDeviceHost, createRulesSource } from '@vers/device';
import type { PlayPorts } from '@vers/device';
import {
  createBrowserLock,
  createBrowserRulesFiles,
  createBrowserSession,
  createBrowserWakes,
  openBrowserPlayStore,
} from '@vers/device-browser';
import { createServers } from '@vers/device-http';
import { acceptPages, serveDevice } from '@vers/link-worker';
import { statNames } from '@vers/stats/names';
import { systemClock } from '@zgeoff/std';
import { SAVE } from './play/constants';
import { startSentryReact } from './start-sentry-react';

// before the first await, because a page that connects early is told of only once
const pages = acceptPages(globalThis, navigator.locks);
const recordFault = startSentryReact();
const session = createBrowserSession(SAVE);

const servers = createServers({
  origin: location.origin,
  clock: systemClock,
  statNames,
  session,
  send: (request) => fetch(request),
  sendWithSession: (request) => fetch(request),
});

const faults: PlayPorts['faults'] = {
  recordFault: (fault) => {
    recordFault(new Error(`The device reported ${fault.kind}`, { cause: fault }));
  },
};

const ports = {
  openGame: servers.openGame,
  clock: systemClock,
  session,
  faults,
  app: { requestUpdate: () => {} },
};

// a worker whose save is gone can play no more, so its pages connect to a new one
const opened = await openBrowserPlayStore(SAVE, () => {
  globalThis.close();
});

const host = createDeviceHost({
  ...ports,
  store: opened.store,
  writer: createBrowserLock(`${SAVE}-writer`, navigator.locks),
  rulesFiles: createBrowserRulesFiles({
    name: SAVE,
    importRules,
    readSource: createRulesSource(ports),
  }),
  wakes: createBrowserWakes(globalThis),
});

pages.start((port) => {
  serveDevice(port, { ...host.openPage(), server: servers.server });
});

await host.run(new AbortController().signal);

// this worker's policy lets it import a blob, and refuses eval and every other site
async function importRules(source: string): Promise<unknown> {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));

  try {
    const rules: unknown = await import(url);

    return rules;
  } finally {
    URL.revokeObjectURL(url);
  }
}
