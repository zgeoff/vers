// first so it runs before any imported module builds a schema
import './disable-zod-jit';
import { openBrowserFiles } from '@vers/sqlite-browser';
import { OFFLINE_RELEASE, OFFLINE_SAVE } from './play/constants';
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

const files = await openBrowserFiles(`${OFFLINE_SAVE}/features`);

await startOfflineFeatures({ files, pagePort, gamePort, release: OFFLINE_RELEASE });
