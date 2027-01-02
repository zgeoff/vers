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
import type { LocalSave } from '@vers/device-contract';
import { createPageAddress } from '@vers/game-client/address';
import { mountGame, readScene } from '@vers/game-client/game';
import {
  createAvatarChoice,
  createPlay,
  createSaveFiles,
  createTrouble,
  readPlayKind,
  writePlayKind,
} from '@vers/game-client/kinds';
import {
  TroubleMessageSchema,
  connectDevice,
  createPageClient,
  hearTrouble,
  openWorkerPort,
} from '@vers/link-worker';
import { createBackgroundWork, ignoreRejection, systemClock, toSettledResult } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { SAVE } from './play/constants';
import { askServiceWorker } from './play/copy/ask-service-worker';
import { createSavedCopy } from './play/copy/create-saved-copy';
import { readNewestPage } from './play/copy/read-newest-page';
import { createEventSender } from './play/create-event-sender';
import { createSignOutRequest } from './play/create-sign-out-request';
import { endSiteSession } from './play/end-site-session';
import { keepStorage } from './play/keep-storage';
import { readCanPlayOffline } from './play/kinds/read-can-play-offline';
import { updateKindAfterSignIn } from './play/kinds/update-kind-after-sign-in';
import { openSignIn } from './play/open-sign-in';
import { pickScene } from './play/pick-scene';
import { prepareSignIn } from './play/prepare-sign-in';
import { readSignedInAccount } from './play/read-signed-in-account';
import { sendSignOut } from './play/send-sign-out';
import { startSentryReact } from './start-sentry-react';

// how long a button that leads to the site waits before it says that there is no connection
const SITE_LIMIT_MS = 8000;

// shorter than a reload waits for the site's page before the saved version opens
const NEWEST_LIMIT_MS = 4000;

// longer than the worker gives itself, so its own answer comes first
const SAVE_LIMIT_MS = 90_000;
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

// the worker of a completely offline game sends it once the save is open
const savePort = Promise.withResolvers<MessagePort>();
let canReadSession = true;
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
  readNewestPage: () => readNewestPage((path, init) => fetch(path, init), NEWEST_LIMIT_MS),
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
  const prepared = await toSettledResult(
    prepareSignIn({
      device,
      session,
      readAccount,
      runLater: (task) => {
        background.run('sign in', task);
      },
    }),
  );

  // the storage that holds who is signed in can't open, whatever the worker says of its own
  if (prepared.status === 'rejected') {
    canReadSession = false;

    trouble.write('failed');

    recordFault(prepared.reason);
  }
}

const localSave: LocalSave<Blob> = {
  download: async () => {
    const port = await savePort.promise;
    const answer = await openSave(port).download();

    return answer.kind === 'answered' ? answer.value : { kind: 'refused' };
  },
  load: async (file) => {
    const port = await savePort.promise;
    const answer = await openSave(port).load(file);

    return answer.kind === 'answered' ? answer.value : { kind: 'refused', why: 'cannot-open' };
  },
};

// a page without HTTPS has no storage manager, whatever the type says
const storage: StorageManager | undefined = navigator.storage;

// the browser is asked once, as the page opens
const storageAnswer = keepStorage(storage);

const canPlayOffline = await readCanPlayOffline(storage);

const scene = readScene(pickScene(document.cookie), () =>
  document.createElement('canvas').getContext('webgl2'),
);

mountGame(container, {
  device,
  play: createPlay({
    kind,
    local: localStorage,
    session: sessionStorage,
    clock: systemClock,
    canPlayOffline,
    localSave:
      kind === 'offline'
        ? createSaveFiles({
            clock: systemClock,
            save: localSave,
            writeDownload,
            forgetAvatar: () => {
              createAvatarChoice(localStorage, 'offline').write(null);
            },
            openPage,
          })
        : null,
    trouble: {
      read: trouble.read,
      subscribe: trouble.subscribe,
      retry: () => {
        location.reload();
      },
    },
    openPage,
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
  scene,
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
  const worker =
    'SharedWorker' in globalThis
      ? new SharedWorker(new URL('start-device-worker.ts', import.meta.url), { type: 'module' })
      : new Worker(new URL('start-device-worker.ts', import.meta.url), { type: 'module' });

  const port = openWorkerPort(worker, navigator.locks);

  hearTrouble(port, (next) => {
    if (canReadSession) {
      trouble.write(next);
    }
  });

  return port;
}

// Each tab has a worker of its own, because no shared worker can start the workers that hold the
// save's files.
function openLocalPort() {
  const worker = new Worker(new URL('start-local-device.ts', import.meta.url), { type: 'module' });

  worker.addEventListener('message', (event) => {
    const [port] = event.ports;

    if (port) {
      savePort.resolve(port);
    } else {
      trouble.write(TroubleMessageSchema.parse(event.data).trouble);
    }
  });

  worker.addEventListener('error', (event) => {
    trouble.write('failed');

    recordFault(new Error('The offline device stopped', { cause: event.message }));
  });

  return openWorkerPort(worker, navigator.locks);
}

// the worker reads only what follows the player, which is no one here
interface SavePortCalls {
  readonly download: (player: null) => ReturnType<LocalSave<Blob>['download']>;
  readonly load: (player: null, file: Blob) => ReturnType<LocalSave<Blob>['load']>;
}

function openSave(port: MessagePort) {
  return createPageClient<SavePortCalls>(port, { download: true, load: true }, SAVE_LIMIT_MS);
}

function openPage(path: string) {
  location.assign(path);
}

function writeDownload(name: string, file: Blob) {
  const link = document.createElement('a');

  link.href = URL.createObjectURL(file);
  link.download = name;

  link.click();

  // the browser can still be reading it when the click returns
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, SAVE_LIMIT_MS);
}

function readAccount(limitMs: number) {
  return readSignedInAccount((path, init) => fetch(path, init), limitMs);
}
