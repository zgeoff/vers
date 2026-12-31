// first so it runs before any imported module builds a schema
import '@vers/utils/disable-zod-jit';
import '@fontsource/chakra-petch/500.css';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/chakra-petch/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import './styled-system/styles.css';
import { createBrowserSession, writeBrowserSession } from '@vers/device-browser';
import { createPageAddress } from '@vers/game-client/address';
import { mountGame } from '@vers/game-client/game';
import { connectDevice, openWorkerPort } from '@vers/link-worker';
import { createBackgroundWork } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { SAVE } from './play/constants';
import { createAvatarChoice } from './play/create-avatar-choice';
import { prepareSignIn } from './play/prepare-sign-in';
import { readSignedInAccount } from './play/read-signed-in-account';
import { startSentryReact } from './start-sentry-react';

const recordFault = startSentryReact();
const container = document.querySelector('#game');

invariant(container, 'The page has no element for the game');

const background = createBackgroundWork({ onError: recordFault });
const device = connectDevice(openPort);

await prepareSignIn({
  device,
  session: {
    read: createBrowserSession(SAVE).readSession,
    write: (accountID) => writeBrowserSession(SAVE, accountID),
  },
  readAccount: (limitMs) => readSignedInAccount((path, init) => fetch(path, init), limitMs),
  runLater: (task) => {
    background.run('sign in', task);
  },
});

mountGame(container, {
  device,
  address: createPageAddress('/play', globalThis),
  choice: createAvatarChoice(localStorage),
  openSignIn: () => {
    const back = encodeURIComponent(location.pathname);

    location.assign(`/login?redirect=${back}`);
  },
  openAccount: () => {
    location.assign('/account');
  },
  recordFault,
});

// every tab shares one worker, and a browser with no shared workers gives each tab its own
function openPort() {
  if ('SharedWorker' in globalThis) {
    return openWorkerPort(
      new SharedWorker(new URL('start-device-worker.ts', import.meta.url), { type: 'module' }),
      navigator.locks,
    );
  }

  return openWorkerPort(
    new Worker(new URL('start-device-worker.ts', import.meta.url), { type: 'module' }),
    navigator.locks,
  );
}
