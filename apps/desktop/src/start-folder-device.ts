import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createDeviceHost, createRulesSource } from '@vers/device';
import type { Page, PlayPorts } from '@vers/device';
import {
  createDiskRulesFiles,
  createFolderLock,
  createSQLiteStorage,
  playShape,
} from '@vers/device-desktop';
import { createPlayStore } from '@vers/device/storage';
import { openFile } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';

export interface FolderDeviceParts extends Pick<
  PlayPorts,
  'clock' | 'faults' | 'openGame' | 'session' | 'wakes'
> {
  // holds what this device plays, and nothing else writes in it
  readonly folder: string;
  readonly openEngine: (path: string) => Engine;
  readonly importRules: (source: string) => Promise<unknown>;
}

interface FolderDevice {
  readonly openPage: () => Page;
  readonly stop: () => Promise<void>;
}

// The device, on the files of one folder, which plays until it is stopped. Null for a save that only a
// newer version of the game opens.
export async function startFolderDevice(parts: FolderDeviceParts): Promise<FolderDevice | null> {
  const rulesFolder = join(parts.folder, 'rules');

  await mkdir(rulesFolder, { recursive: true });

  const play = parts.openEngine(join(parts.folder, 'play.db'));
  const opened = openFile(play, playShape);

  if (opened.kind === 'newer') {
    return null;
  }

  if (opened.kind !== 'opened') {
    throw new Error(`play.db can't open: ${opened.kind}`);
  }

  const lock = parts.openEngine(join(parts.folder, 'lock.db'));

  const host = createDeviceHost({
    clock: parts.clock,
    faults: parts.faults,
    openGame: parts.openGame,
    session: parts.session,
    store: createPlayStore(createSQLiteStorage(play)),
    writer: createFolderLock(lock, parts.clock),
    rulesFiles: createDiskRulesFiles(rulesFolder, parts.importRules, createRulesSource(parts)),
    wakes: parts.wakes,
  });

  const stopping = new AbortController();

  const playing = host.run(stopping.signal);

  return {
    openPage: host.openPage,
    stop: async () => {
      stopping.abort();

      await playing;

      opened.file.close();
      lock.close();
    },
  };
}
