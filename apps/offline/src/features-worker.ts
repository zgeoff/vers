import { openBrowserFiles } from '@vers/sqlite-browser';
import { startConsoleLog } from './logs/start-console-log';
import { startOfflineFeatures } from './start-offline-features';

declare const __REVISION__: string;

startConsoleLog();

const ready = Promise.withResolvers<MessageEvent<unknown>>();

globalThis.addEventListener('message', ready.resolve, { once: true });

const message = await ready.promise;

const [pagePort, gamePort] = message.ports;

if (!pagePort || !gamePort) {
  throw new Error('Missing port');
}

const files = await openBrowserFiles('foundation/features');

await startOfflineFeatures({ files, pagePort, gamePort, release: __REVISION__ });
