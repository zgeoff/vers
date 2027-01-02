// first so it runs before any imported module builds a schema
import './disable-zod-jit';
import { createDeviceHost, createRulesSource } from '@vers/device';
import type { PlayPorts } from '@vers/device';
import {
  createBrowserLock,
  createBrowserRulesFiles,
  createBrowserSession,
  createBrowserWakes,
  openBrowserPlayStore,
  writeBrowserSession,
} from '@vers/device-browser';
import type { FeatureCalls } from '@vers/feature';
import {
  acceptPages,
  createPageClient,
  randomBytes,
  readPortAccount,
  serveDevice,
  startWorkers,
} from '@vers/link-worker';
import type { WorkerStates } from '@vers/link-worker';
import { createLocalServer } from '@vers/local-game';
import { playerCalls } from '@vers/local-game/player-calls';
import type { PlayerCalls } from '@vers/play/contract';
import { systemClock } from '@zgeoff/std';
import { importRules } from './import-rules';
import { OFFLINE_SAVE } from './play/constants';
import { pickTrouble } from './play/kinds/pick-trouble';
import type { TroubleMessage } from './play/kinds/trouble-message-schema';
import { startSentryReact } from './start-sentry-react';

// before the first await, because a page that connects early is told of only once
const pages = acceptPages(globalThis, navigator.locks);
const recordFault = startSentryReact();

// The game and its features hold their files for as long as they run, and no second worker can open
// them. So one tab at a time plays, and the next one starts nothing until that tab has closed.
const lock = createBrowserLock(`${OFFLINE_SAVE}-game`, navigator.locks);

await lock.runAsWriter(new AbortController().signal, playHere, () => {
  tellPage({ trouble: 'other-tab' });
});

async function playHere() {
  tellPage({ trouble: null });

  const gameOpened = Promise.withResolvers<ReturnType<typeof openGame>>();
  let features: ReturnType<typeof openFeatures> | null = null;

  const starting = startWorkers(openWorker, reportStates, (service, port) => {
    if (service === 'game') {
      gameOpened.resolve(openGame(port));
    } else {
      // a silent worker is replaced, and the new one has a port of its own
      features = openFeatures(port);
    }
  });

  try {
    await starting;
  } catch {
    // the page already says why, and nothing can play until it loads again
    return;
  }

  const game = await gameOpened.promise;
  const accountID = await game.account;

  const session = createBrowserSession(OFFLINE_SAVE);

  const saved = await session.readSession();

  // the same save stays signed in on this device
  if (saved?.accountID !== accountID) {
    await writeBrowserSession(OFFLINE_SAVE, accountID);
  }

  const faults: PlayPorts['faults'] = {
    recordFault: (fault) => {
      recordFault(new Error(`The offline device reported ${fault.kind}`, { cause: fault }));
    },
  };

  const ports = { openGame: () => game.calls, clock: systemClock, session, faults };

  // a worker whose save is gone can play no more, so the player loads the page again
  const opened = await openBrowserPlayStore(OFFLINE_SAVE, () => {
    tellPage({ trouble: 'failed' });
  });

  const host = createDeviceHost({
    ...ports,
    store: opened.store,
    writer: createBrowserLock(`${OFFLINE_SAVE}-writer`, navigator.locks),
    rulesFiles: createBrowserRulesFiles({
      name: OFFLINE_SAVE,
      importRules,
      readSource: createRulesSource(ports),
    }),
    wakes: createBrowserWakes(globalThis),
  });

  const server = createLocalServer({
    accountID,
    game: game.calls,
    callFeature: (sent) =>
      features ? features.call(sent) : Promise.resolve({ kind: 'no-answer' }),
    clock: systemClock,
    random: randomBytes,
  });

  pages.start((port) => {
    serveDevice(port, { ...host.openPage(), server });
  });

  await host.run(new AbortController().signal);
}

function openGame(port: MessagePort) {
  return {
    account: readPortAccount(port),
    calls: createPageClient<PlayerCalls>(port, playerCalls),
  };
}

function openFeatures(port: MessagePort) {
  return createPageClient<FeatureCalls>(port, { call: true });
}

function openWorker(service: keyof WorkerStates) {
  return service === 'game'
    ? new Worker(new URL('start-game-worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('start-features-worker.ts', import.meta.url), { type: 'module' });
}

function reportStates(states: WorkerStates) {
  tellPage({ trouble: pickTrouble(states.game) });

  for (const service of ['game', 'features'] as const) {
    const state = states[service];

    if (state.kind === 'failed' || state.kind === 'silent') {
      recordFault(
        new Error(`The offline ${service} worker is ${state.kind}`, { cause: state.why }),
      );
    }
  }
}

function tellPage(message: TroubleMessage) {
  globalThis.postMessage(message);
}
