// first so it runs before any imported module builds a schema
import './disable-zod-jit';
import { createSavedName } from '@vers/device-browser';
import { createBrowserSaveFolders, openBrowserFiles } from '@vers/sqlite-browser';
import { OFFLINE_RELEASE, OFFLINE_SAVE } from './play/constants';
import { readWorkerName } from './read-worker-name';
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

// the device named this worker after the save that it opens
const save = readWorkerName();

const files = await openBrowserFiles(`${save}/game`);

const folders = createBrowserSaveFolders({
  root: OFFLINE_SAVE,
  writeName: createSavedName(OFFLINE_SAVE).write,
});

await startOfflineGame({ files, folders, pagePort, release: OFFLINE_RELEASE });
