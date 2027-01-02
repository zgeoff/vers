import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { PlayPorts } from '@vers/device';
import type { LocalSave } from '@vers/device-contract';
import { createFolderLock, createFolderSavedName } from '@vers/device-desktop';
import type { FeatureCalls } from '@vers/feature';
import { openLocalWorkers, randomBytes } from '@vers/link-worker';
import type { WorkerStates } from '@vers/link-worker';
import { createLocalPlay } from '@vers/local-game';
import { playerCalls } from '@vers/local-game/player-calls';
import type { PlayerCalls } from '@vers/play/contract';
import { createPlayTrouble } from './create-play-trouble';
import type { TroubleParts } from './create-play-trouble';
import { startFolderDevice } from './start-folder-device';
import type { FolderDeviceParts } from './start-folder-device';
import type { ProgramPlay, RunningPlay } from './start-program';

interface OfflinePlayParts
  extends
    TroubleParts,
    Pick<FolderDeviceParts, 'clock' | 'folder' | 'importRules' | 'openEngine' | 'wakes'> {}

// A completely offline game: its device, and a worker each for its game and its features.
export function startOfflinePlay(parts: OfflinePlayParts): RunningPlay {
  const play = Promise.withResolvers<ProgramPlay>();
  const save = Promise.withResolvers<LocalSave<Blob>>();
  const savedName = createFolderSavedName(parts.folder);
  const trouble = createPlayTrouble(parts);
  let played: string | null = null;

  const playHere = async () => {
    trouble.write(null);

    const name = savedName.open();

    played = name;

    removeOtherSaves(savedName, name, parts.recordFault);

    const opened = await openSave({ ...parts, writeTrouble: trouble.write }, name);

    if (opened === null) {
      trouble.write('newer');

      return;
    }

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

  trouble.run('play offline', async () => {
    await mkdir(parts.folder, { recursive: true });

    // the game and its features hold their files for as long as they run
    const lock = createFolderLock(parts.openEngine(join(parts.folder, 'lock.db')), parts.clock);

    await lock.runAsWriter(new AbortController().signal, playHere, () => {
      trouble.write('other-tab');
    });
  });

  return {
    play: play.promise,
    save: save.promise,
    takeSignIn: () => Promise.resolve(),

    // this save stopped, or a load has put another one in its place
    isOver: () => trouble.isOver() || (played !== null && savedName.open() !== played),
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
    writeTrouble: parts.writeTrouble,
    recordFault: parts.recordFault,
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

  if (device === null) {
    return null;
  }

  const play = createLocalPlay({
    clock: parts.clock,
    random: randomBytes,
    workers,
    openPage: device.openPage,
  });

  return { device, ...play };
}

// Bun tells a worker no name, so each reads from its arguments which save to open
function openWorker(service: keyof WorkerStates, folder: string) {
  const options = { type: 'module' as const, argv: [folder] };

  return service === 'game'
    ? new Worker(new URL('start-game-worker.ts', import.meta.url), options)
    : new Worker(new URL('start-features-worker.ts', import.meta.url), options);
}
