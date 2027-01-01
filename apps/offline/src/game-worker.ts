import { openBrowserFiles } from '@vers/sqlite-browser';
import { startConsoleLog } from './logs/start-console-log';
import { startOfflineGame } from './start-offline-game';

declare const __REVISION__: string;

startConsoleLog();

const ready = Promise.withResolvers<MessageEvent<unknown>>();

globalThis.addEventListener('message', ready.resolve, { once: true });

const message = await ready.promise;

const [pagePort] = message.ports;

if (!pagePort) {
  throw new Error('Missing port');
}

const files = await openBrowserFiles('foundation/game');

await startOfflineGame({ files, pagePort, release: __REVISION__ });
