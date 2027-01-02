// first so it runs before any imported module builds a schema
import './disable-zod-jit';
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
import './play/loading.css';
import { createBrowserSession, writeBrowserSession } from '@vers/device-browser';
import { createPageAddress } from '@vers/game-client/address';
import { mountGame } from '@vers/game-client/game';
import { connectDevice, openWorkerPort } from '@vers/link-worker';
import { createBackgroundWork, ignoreRejection, systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { SAVE } from './play/constants';
import { askServiceWorker } from './play/copy/ask-service-worker';
import { createSavedCopy } from './play/copy/create-saved-copy';
import { createAvatarChoice } from './play/create-avatar-choice';
import { createEventSender } from './play/create-event-sender';
import { createSignOutRequest } from './play/create-sign-out-request';
import { endSiteSession } from './play/end-site-session';
import { keepStorage } from './play/keep-storage';
import { createPlay } from './play/kinds/create-play';
import { createTrouble } from './play/kinds/create-trouble';
import { readCanPlayOffline } from './play/kinds/read-can-play-offline';
import { readPlayKind } from './play/kinds/read-play-kind';
import { TroubleMessageSchema } from './play/kinds/trouble-message-schema';
import { updateKindAfterSignIn } from './play/kinds/update-kind-after-sign-in';
import { writePlayKind } from './play/kinds/write-play-kind';
import { openSignIn } from './play/open-sign-in';
import { pickScene } from './play/pick-scene';
import { prepareSignIn } from './play/prepare-sign-in';
import { readSignedInAccount } from './play/read-signed-in-account';
import { sendSignOut } from './play/send-sign-out';
import { startSentryReact } from './start-sentry-react';

// how long a button that leads to the site waits before it says that there is no connection
const SITE_LIMIT_MS = 8000;
const recordFault = startSentryReact();
const container = document.querySelector('#game');

invariant(container, 'The page has no element for the game');

const background = createBackgroundWork({ onError: recordFault });
const trouble = createTrouble();

// every page takes it as it starts, so one that can't log out leaves nothing for the next sign-in
let signOutAccountID = createSignOutRequest(sessionStorage).take();

// only the account's own game can log it out
if (signOutAccountID !== null) {
  writePlayKind(localStorage, 'account');
}

updateKindAfterSignIn(document, localStorage);

const kind = readPlayKind(localStorage);
const openDevicePort = kind === 'offline' ? openLocalPort : openPort;
const device = connectDevice(openDevicePort);

const session = {
  read: createBrowserSession(SAVE).readSession,
  write: (accountID: string | null) => writeBrowserSession(SAVE, accountID),
};

const copy = createSavedCopy({
  register:
    'serviceWorker' in navigator
      ? () =>
          navigator.serviceWorker.register('/play/service-worker.js', {
            scope: '/play',
            updateViaCache: 'none',
          })
      : null,
  ask: (worker, question) => askServiceWorker(systemClock, worker, question),
  ownFile: new URL(import.meta.url).pathname,
  clock: systemClock,
  reload: () => {
    location.reload();
  },
  runLater: (task) => {
    background.run('follow the saved copy', task);
  },
});

const website = import.meta.env['VITE_UMAMI_WEBSITE_ID'];

const sendEvent = createEventSender({
  // a page that closes still sends it
  post: (path, body) =>
    fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }),

  // whoever turned off the site's count in this browser stays out of it here
  readVisit: () =>
    website === undefined || website === '' || localStorage.getItem('umami.disabled') !== null
      ? null
      : {
          website,
          hostname: location.hostname,
          language: navigator.language,
          screen: `${screen.width}x${screen.height}`,
        },
});

ignoreRejection(
  sendEvent({
    name: 'page_opened',
    path: location.pathname,
    referrer: document.referrer.startsWith(location.origin) ? '' : document.referrer,
  }),
  'a page that opens with no connection counts no visit',
);

if (kind === 'account') {
  await prepareSignIn({
    device,
    session,
    readAccount,
    runLater: (task) => {
      background.run('sign in', task);
    },
  });
}

// a page without HTTPS has no storage manager, whatever the type says
const storage: StorageManager | undefined = navigator.storage;

// the browser is asked once, as the page opens
const storageAnswer = keepStorage(storage);

const canPlayOffline = await readCanPlayOffline(storage);

mountGame(container, {
  device,
  play: createPlay({
    kind,
    local: localStorage,
    session: sessionStorage,
    clock: systemClock,
    canPlayOffline,
    trouble: {
      read: trouble.read,
      subscribe: trouble.subscribe,
      retry: () => {
        location.reload();
      },
    },
    openPage: (path) => {
      location.assign(path);
    },
  }),
  address: createPageAddress('/play', globalThis),
  clock: systemClock,
  choice: createAvatarChoice(localStorage, kind),
  openSignIn: () =>
    openSignIn({
      readAccount: () => readAccount(SITE_LIMIT_MS),
      reload: () => {
        location.reload();
      },
      openLogin: () => {
        const back = encodeURIComponent(location.pathname);

        location.assign(`/login?redirect=${back}`);
      },
    }),
  openAccount: async () => {
    const site = await readAccount(SITE_LIMIT_MS);

    if (site.kind === 'no-answer') {
      return false;
    }

    location.assign('/account');

    return true;
  },
  takeSignOut: () => {
    const accountID = signOutAccountID;

    signOutAccountID = null;

    return accountID;
  },
  endSession: (accountID) =>
    endSiteSession(
      {
        session,
        sendSignOut: (signedOutID) => sendSignOut((path, init) => fetch(path, init), signedOutID),
        openHome: () => {
          location.assign('/');
        },
      },
      accountID,
    ),
  copy,
  readStorage: () => storageAnswer,
  scene: pickScene(document.cookie),
  recordFault,
  recordEvent: (event) => {
    // the server knows none of the fights that no account played
    if (kind === 'account' || event.name === 'avatar_created') {
      ignoreRejection(
        sendEvent(event),
        'losing an event has no effect on the play that it is about',
      );
    }
  },
});

background.run('save the game on this device', copy.start);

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

// Each tab has a worker of its own, because no shared worker can start the workers that hold the
// save's files.
function openLocalPort() {
  const worker = new Worker(new URL('start-local-device.ts', import.meta.url), { type: 'module' });

  worker.addEventListener('message', (event) => {
    trouble.write(TroubleMessageSchema.parse(event.data).trouble);
  });

  worker.addEventListener('error', (event) => {
    trouble.write('failed');

    recordFault(new Error('The offline device stopped', { cause: event.message }));
  });

  return openWorkerPort(worker, navigator.locks);
}

function readAccount(limitMs: number) {
  return readSignedInAccount((path, init) => fetch(path, init), limitMs);
}
