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
import './page/loading.css';
import { createPageAddress } from '@vers/game-client/address';
import { mountGame, readScene } from '@vers/game-client/game';
import {
  createAvatarChoice,
  createPlay,
  createSaveLoader,
  createTrouble,
  readPlayKind,
} from '@vers/game-client/kinds';
import { connectDevice, openWindowPort } from '@vers/link-worker';
import { createBackgroundWork, ignoreRejection, systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import type { AppState } from './app-calls/app-contract';
import { createAppLink } from './page/create-app-link';
import { createCopy } from './page/create-copy';
import { createSettingsStorage } from './page/create-settings-storage';

// what Tauri puts on the page's window
declare global {
  var __TAURI__: {
    readonly core: {
      readonly Channel: new (onMessage: (line: string | null) => void) => object;
      readonly invoke: (command: string, input: Readonly<Record<string, unknown>>) => Promise<void>;
    };
  };
}

const tauri = globalThis.__TAURI__.core;
const container = document.querySelector('#game');

invariant(container, 'The page has no element for the game');

const app = createAppLink(systemClock);
const background = createBackgroundWork({ onError: recordFault });

globalThis.addEventListener('error', (event) => {
  const cause: unknown = event instanceof ErrorEvent ? event.error : null;

  // the browser's own notices, such as one about a layout that is still changing, hold no error
  if (cause !== null) {
    recordFault(cause);
  }
});

globalThis.addEventListener('unhandledrejection', (event) => {
  if (event instanceof PromiseRejectionEvent) {
    recordFault(event.reason);
  }
});

const device = connectDevice(() => {
  const ports = openWindowPort({
    connect: (onLine) => tauri.invoke('connect', { output: new tauri.Channel(onLine) }),
    send: (line) => tauri.invoke('send', { line }),
  });

  app.connect(ports.app);

  return ports;
});

const settings = await app.askUntilAnswered((program) => program.readSettings());

const storage = createSettingsStorage(settings, (key, value) =>
  app.askUntilAnswered((program) => program.writeSetting({ key, value })),
);

const kind = readPlayKind(storage);
const choice = createAvatarChoice(storage, kind);
const trouble = createTrouble();
const copy = createCopy();

const localSave = {
  download: () => app.ask((program) => program.downloadSave(), false),
  load: createSaveLoader({
    load: (file) =>
      app.ask((program) => program.loadSave(file), { kind: 'refused', why: 'cannot-open' }),
    forgetAvatar: () => {
      choice.write(null);
    },
    openPage,
  }),
};

const sceneSetting = storage.getItem('vers-scene') === 'off' ? 'off' : 'on';
const scene = readScene(sceneSetting, () => document.createElement('canvas').getContext('webgl2'));

mountGame(container, {
  device,
  play: createPlay({
    kind,
    local: storage,
    session: sessionStorage,
    clock: systemClock,
    canPlayOffline: true,
    localSave: kind === 'offline' ? localSave : null,
    trouble: { read: trouble.read, subscribe: trouble.subscribe, retry: reload },
    openPage,
  }),
  address: createPageAddress('/play', globalThis),
  clock: systemClock,
  choice,
  openSignIn: () => app.ask((program) => program.signIn(), false),
  openAccount: () => app.ask((program) => program.openAccount(), false),

  // only the site's own pages ask for this
  takeSignOut: () => null,
  endSession: async (accountID) => {
    const hasEnded = await app.ask((program) => program.endSession({ accountID }), false);

    if (hasEnded) {
      openPage('/play');
    }

    return hasEnded;
  },
  copy: {
    read: copy.read,
    subscribe: copy.subscribe,
    update: async () => {
      const isChosen = await app.ask((program) => program.installUpdate(), false);

      // the newer build opens in place of this page
      if (isChosen) {
        reload();
      }

      return isChosen;
    },
  },

  // no system clears the folder of an app when it is short of space
  readStorage: () => Promise.resolve('kept'),
  scene,
  recordFault,
  recordEvent: (event) => {
    // the server knows none of the fights that no account played
    if (kind === 'account' && event.name !== 'avatar_created') {
      ignoreRejection(
        app.ask((program) => program.recordEvent(event), undefined),
        'losing an event has no effect on the play that it is about',
      );
    }
  },
});

globalThis.addEventListener('online', () => {
  background.run('say that the connection is back', () =>
    app.ask((program) => program.wake(), undefined),
  );
});

let signInID: AppState['signInID'] | undefined;

background.run('follow the app', () =>
  app.follow((state) => {
    trouble.write(state.trouble);
    copy.write(state.hasUpdate);

    // a new sign-in starts the game afresh, as the site's login page does in a browser
    if (signInID !== undefined && state.signInID !== null && state.signInID !== signInID) {
      reload();
    }

    signInID = state.signInID;
  }),
);

function openPage(path: string) {
  background.run('open a page', async () => {
    await storage.flush();

    location.assign(path);
  });
}

function reload() {
  background.run('load the page again', async () => {
    await storage.flush();

    location.reload();
  });
}

function recordFault(cause: unknown) {
  const error = cause instanceof Error ? cause : new Error(String(cause));

  ignoreRejection(
    app.ask(
      (program) => program.recordFault({ message: error.message, stack: error.stack ?? null }),
      undefined,
    ),
    'a fault that no program takes is lost',
  );
}
