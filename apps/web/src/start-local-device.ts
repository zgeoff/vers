// first so it runs before any imported module builds a schema
import './disable-zod-jit';
import { createDeviceHost, createRulesSource } from '@vers/device';
import type { PlayPorts } from '@vers/device';
import {
  createBrowserLock,
  createBrowserRulesFiles,
  createBrowserSession,
  createBrowserWakes,
  createSavedName,
  openBrowserPlayStore,
  removeOtherSaves,
  writeBrowserSession,
} from '@vers/device-browser';
import type { LocalSave } from '@vers/device-contract';
import type { FeatureCalls } from '@vers/feature';
import {
  acceptPages,
  createPageClient,
  randomBytes,
  readPortAccount,
  serveDevice,
  servePortCalls,
  startWorkers,
} from '@vers/link-worker';
import type { WorkerStates } from '@vers/link-worker';
import { createLocalServer } from '@vers/local-game';
import { playerCalls } from '@vers/local-game/player-calls';
import { createLocalSave } from '@vers/local-game/save';
import type { PlayerCalls } from '@vers/play/contract';
import { systemClock } from '@zgeoff/std';
import { z } from 'zod';
import { importRules } from './import-rules';
import { OFFLINE_SAVE } from './play/constants';
import { pickTrouble } from './play/kinds/pick-trouble';
import type { TroubleMessage } from './play/kinds/trouble-message-schema';
import { startSentryReact } from './start-sentry-react';

// a copy settles play and a load checks three files, which both take longer than a call of the game
const SAVE_CALL_LIMIT_MS = 60_000;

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

  const name = await createSavedName(OFFLINE_SAVE).open();

  // nothing makes a new folder until it is over, because it would take that one too
  const clearing = clearOtherSaves(name);
  const gameOpened = Promise.withResolvers<ReturnType<typeof openGame>>();
  let features: ReturnType<typeof openFeatures> | null = null;

  const starting = startWorkers(
    (service) => openWorker(service, name),
    reportStates,
    (service, port) => {
      if (service === 'game') {
        gameOpened.resolve(openGame(port));
      } else {
        // a silent worker is replaced, and the new one has a port of its own
        features = openFeatures(port);
      }
    },
  );

  try {
    await starting;
  } catch {
    // the page already says why, and nothing can play until it loads again
    return;
  }

  const game = await gameOpened.promise;
  const accountID = await game.account;

  const session = createBrowserSession(name);

  const saved = await session.readSession();

  // the same save stays signed in on this device
  if (saved?.accountID !== accountID) {
    await writeBrowserSession(name, accountID);
  }

  const faults: PlayPorts['faults'] = {
    recordFault: (fault) => {
      recordFault(new Error(`The offline device reported ${fault.kind}`, { cause: fault }));
    },
  };

  const ports = { openGame: () => game.calls, clock: systemClock, session, faults };

  // a worker whose save is gone can play no more, so the player loads the page again
  const opened = await openBrowserPlayStore(name, () => {
    tellPage({ trouble: 'failed' });
  });

  const host = createDeviceHost({
    ...ports,
    store: opened.store,
    writer: createBrowserLock(`${name}-writer`, navigator.locks),
    rulesFiles: createBrowserRulesFiles({
      name,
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

  const own = host.openPage();

  const localSave = createLocalSave({
    clock: systemClock,
    sendAll: () => own.calls.sendAll(),
    readFeatures: async () => {
      const answer = await features?.save.readFile();

      return readValue(answer);
    },
    makeCopy: async (copied) => {
      await clearing;

      const answer = await game.save.makeCopy(copied);

      return readValue(answer);
    },
    loadSave: async (file) => {
      await clearing;

      const answer = await game.save.loadSave(file);

      return readValue(answer);
    },
  });

  serveSave(localSave);

  await host.run(new AbortController().signal);
}

// the first value of each is the player, which the worker adds itself
interface GameSaveCalls {
  readonly makeCopy: (player: null, features: Uint8Array) => Promise<Blob>;
  readonly loadSave: (player: null, file: Blob) => ReturnType<LocalSave<Blob>['load']>;
}

interface FeaturesSaveCalls {
  readonly readFile: (player: null) => Promise<Uint8Array>;
}

function openGame(port: MessagePort) {
  return {
    account: readPortAccount(port),
    calls: createPageClient<PlayerCalls>(port, playerCalls),
    save: createPageClient<GameSaveCalls>(
      port,
      { makeCopy: true, loadSave: true },
      SAVE_CALL_LIMIT_MS,
    ),
  };
}

function openFeatures(port: MessagePort) {
  return {
    ...createPageClient<FeatureCalls>(port, { call: true }),
    save: createPageClient<FeaturesSaveCalls>(port, { readFile: true }, SAVE_CALL_LIMIT_MS),
  };
}

// each worker reads from its own name which save to open
function openWorker(service: keyof WorkerStates, name: string) {
  return service === 'game'
    ? new Worker(new URL('start-game-worker.ts', import.meta.url), { type: 'module', name })
    : new Worker(new URL('start-features-worker.ts', import.meta.url), { type: 'module', name });
}

// a folder that can't go now goes at a later start
async function clearOtherSaves(name: string) {
  try {
    await removeOtherSaves(OFFLINE_SAVE, name);
  } catch (error) {
    recordFault(error);
  }
}

// null when the worker gave no answer
function readValue<Value>(
  answer: { readonly kind: string; readonly value?: Value } | undefined,
): Value | null {
  return answer?.value ?? null;
}

// the page asks for a download or a load on a port of their own
function serveSave(save: LocalSave<Blob>) {
  const channel = new MessageChannel();

  const file = z.instanceof(Blob);

  servePortCalls(channel.port1, (name, args) => {
    if (name === 'download') {
      return save.download();
    }

    return name === 'load'
      ? save.load(file.parse(args[0]))
      : Promise.reject(new Error('NOT_FOUND'));
  });

  globalThis.postMessage(null, { transfer: [channel.port2] });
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
