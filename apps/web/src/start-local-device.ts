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
  openLocalWorkers,
  pickTrouble,
  randomBytes,
  serveDevice,
  servePortCalls,
} from '@vers/link-worker';
import type { TroubleMessage, WorkerStates } from '@vers/link-worker';
import { createLocalServer } from '@vers/local-game';
import { playerCalls } from '@vers/local-game/player-calls';
import { createLocalSave } from '@vers/local-game/save';
import type { PlayerCalls } from '@vers/play/contract';
import { systemClock, toSettledResult } from '@zgeoff/std';
import { z } from 'zod';
import { importRules } from './import-rules';
import { OFFLINE_SAVE } from './play/constants';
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

  const name = await createSavedName(OFFLINE_SAVE).open();

  // nothing makes a new folder until it is over, because it would take that one too
  const clearing = clearOtherSaves(name);

  // a worker that the browser refuses throws here, and ends this one, which the page hears of
  const starting = openLocalWorkers<PlayerCalls, FeatureCalls>({
    openWorker: (service) => openWorker(service, name),
    onChange: reportStates,
    gameCalls: playerCalls,
    featureCalls: { call: true },
  });

  const opening = await toSettledResult(starting);

  // the page already says why, and nothing can play until it loads again
  if (opening.status === 'rejected') {
    return;
  }

  const workers = opening.value;
  const accountID = workers.accountID;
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

  const ports = { openGame: () => workers.game, clock: systemClock, session, faults };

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
    game: workers.game,
    callFeature: (sent) =>
      workers.findFeatures()?.call(sent) ?? Promise.resolve({ kind: 'no-answer' }),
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
    readFeatures: workers.save.readFeatures,
    makeCopy: async (copied) => {
      await clearing;

      return workers.save.makeCopy(copied);
    },
    loadSave: async (file) => {
      await clearing;

      return workers.save.loadSave(file);
    },
  });

  serveSave(localSave);

  await host.run(new AbortController().signal);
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
