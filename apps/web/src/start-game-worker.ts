// first so it runs before any imported module builds a schema
import './disable-zod-jit';
import { openBrowserFiles } from '@vers/sqlite-browser';
import { OFFLINE_RELEASE, OFFLINE_SAVE } from './play/constants';
import { startConsoleLog } from './start-console-log';
import { startOfflineGame } from './start-offline-game';

startConsoleLog();

const ready = Promise.withResolvers<MessageEvent<unknown>>();

globalThis.addEventListener('message', ready.resolve, { once: true });

const message = await ready.promise;

const [pagePort] = message.ports;

if (!pagePort) {
  throw new Error('Missing port');
}

const files = await openBrowserFiles(`${OFFLINE_SAVE}/game`);

await startOfflineGame({ files, pagePort, release: OFFLINE_RELEASE });
