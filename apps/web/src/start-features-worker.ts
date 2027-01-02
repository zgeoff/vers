// first so it runs before any imported module builds a schema
import './disable-zod-jit';
import { openBrowserFiles } from '@vers/sqlite-browser';
import { OFFLINE_RELEASE } from './play/constants';
import { readWorkerName } from './read-worker-name';
import { startConsoleLog } from './start-console-log';
import { startOfflineFeatures } from './start-offline-features';

startConsoleLog();

const ready = Promise.withResolvers<MessageEvent<unknown>>();

globalThis.addEventListener('message', ready.resolve, { once: true });

const message = await ready.promise;

const [pagePort, gamePort] = message.ports;

if (!pagePort || !gamePort) {
  throw new Error('Missing port');
}

// the device named this worker after the save that it opens
const save = readWorkerName();

const files = await openBrowserFiles(`${save}/features`);

await startOfflineFeatures({ files, pagePort, gamePort, release: OFFLINE_RELEASE });
