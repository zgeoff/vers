import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { PlayPorts } from '@vers/device';
import type { LocalSave } from '@vers/device-contract';
import { createFolderLock, createFolderSavedName } from '@vers/device-desktop';
import type { FeatureCalls } from '@vers/feature';
import { openLocalWorkers, pickTrouble, randomBytes } from '@vers/link-worker';
import type { TroubleMessage, WorkerState, WorkerStates } from '@vers/link-worker';
import { createLocalServer } from '@vers/local-game';
import { playerCalls } from '@vers/local-game/player-calls';
import { createLocalSave } from '@vers/local-game/save';
import type { PlayerCalls } from '@vers/play/contract';
import { createBackgroundWork } from '@zgeoff/std';
import { startFolderDevice } from './start-folder-device';
import type { FolderDeviceParts } from './start-folder-device';
import type { ProgramPlay, RunningPlay } from './start-program';

type Trouble = TroubleMessage['trouble'];

interface OfflinePlayParts extends Pick<
  FolderDeviceParts,
  'clock' | 'folder' | 'importRules' | 'openEngine' | 'wakes'
> {
  // why the game can't play, and null when it can
  readonly writeTrouble: (trouble: Trouble) => void;
  readonly recordFault: (fault: unknown) => void;
}

// A completely offline game: its device, and a worker each for its game and its features.
export async function startOfflinePlay(parts: OfflinePlayParts): Promise<RunningPlay> {
  await mkdir(parts.folder, { recursive: true });

  const play = Promise.withResolvers<ProgramPlay>();
  const save = Promise.withResolvers<LocalSave<Blob>>();
  const savedName = createFolderSavedName(parts.folder);
  let played: string | null = null;
  let trouble: Trouble = null;

  const writeTrouble = (next: Trouble) => {
    trouble = next;

    parts.writeTrouble(next);
  };

  const playHere = async () => {
    writeTrouble(null);

    const name = savedName.open();

    played = name;

    removeOtherSaves(savedName, name, parts.recordFault);

    const opened = await openSave({ ...parts, writeTrouble }, name);

    const stopped = Promise.withResolvers<void>();

    save.resolve(opened.save);

    play.resolve({
      openPage: opened.device.openPage,
      server: opened.server,
      stop: async () => {
        await opened.device.stop();

        stopped.resolve();
      },
    });

    await stopped.promise;
  };

  const background = createBackgroundWork({
    onError: (error) => {
      parts.recordFault(error);

      // the worker that failed may have said more
      if (trouble === null) {
        writeTrouble('failed');
      }
    },
  });

  // the game and its features hold their files for as long as they run
  const lock = createFolderLock(parts.openEngine(join(parts.folder, 'lock.db')), parts.clock);

  background.run('play offline', () =>
    lock.runAsWriter(new AbortController().signal, playHere, () => {
      writeTrouble('other-tab');
    }),
  );

  return {
    play: play.promise,
    save: save.promise,
    takeSignIn: () => Promise.resolve(),

    // a load has put another save in place of this one, or this one stopped
    isOver: () =>
      (played !== null && savedName.open() !== played) ||
      (trouble !== null && trouble !== 'other-tab'),
  };
}

// a folder that can't go now goes at a later start
function removeOtherSaves(
  savedName: ReturnType<typeof createFolderSavedName>,
  name: string,
  recordFault: OfflinePlayParts['recordFault'],
) {
  try {
    savedName.removeOthers(name);
  } catch (error) {
    recordFault(error);
  }
}

async function openSave(parts: OfflinePlayParts, name: string) {
  const folder = join(parts.folder, name);

  const workers = await openLocalWorkers<PlayerCalls, FeatureCalls>({
    openWorker: (service) => openWorker(service, folder),
    onChange: (states) => {
      reportStates(parts, states);
    },
    gameCalls: playerCalls,
    featureCalls: { call: true },
  });

  const accountID = workers.accountID;

  // a loaded save has a folder of its own, and so counts as another device
  const session: PlayPorts['session'] = {
    readSession: () => Promise.resolve({ accountID, deviceID: name, isCurrent: () => true }),
  };

  const device = await startFolderDevice({
    clock: parts.clock,
    openEngine: parts.openEngine,
    importRules: parts.importRules,
    wakes: parts.wakes,
    folder,
    session,
    openGame: () => workers.game,
    faults: {
      recordFault: (fault) => {
        parts.recordFault(new Error(`The offline device reported ${fault.kind}`, { cause: fault }));
      },
    },
  });

  const own = device.openPage();

  return {
    device,
    server: createLocalServer({
      accountID,
      game: workers.game,
      callFeature: (sent) =>
        workers.findFeatures()?.call(sent) ?? Promise.resolve({ kind: 'no-answer' }),
      clock: parts.clock,
      random: randomBytes,
    }),
    save: createLocalSave({
      clock: parts.clock,
      sendAll: () => own.calls.sendAll(),
      readFeatures: workers.save.readFeatures,
      makeCopy: workers.save.makeCopy,
      loadSave: workers.save.loadSave,
    }),
  };
}

// Bun tells a worker no name, so each reads from its arguments which save to open
function openWorker(service: keyof WorkerStates, folder: string) {
  const options = { type: 'module' as const, argv: [folder] };

  return service === 'game'
    ? new Worker(new URL('start-game-worker.ts', import.meta.url), options)
    : new Worker(new URL('start-features-worker.ts', import.meta.url), options);
}

function reportStates(
  parts: Pick<OfflinePlayParts, 'recordFault' | 'writeTrouble'>,
  states: WorkerStates,
) {
  parts.writeTrouble(pickTrouble(pickErrorLine(states.game)));

  for (const service of ['game', 'features'] as const) {
    const state = states[service];

    if (state.kind === 'failed' || state.kind === 'silent') {
      parts.recordFault(
        new Error(`The offline ${service} worker is ${state.kind}`, { cause: state.why }),
      );
    }
  }
}

// Bun puts some of the worker's code around the error that it stopped with
function pickErrorLine(state: WorkerState): WorkerState {
  const line = state.why?.split('\n').find((text) => text.startsWith('error: '));

  return { kind: state.kind, why: line ?? state.why };
}
