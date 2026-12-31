import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createDeviceHost, createRulesSource } from '@vers/device';
import type { PlayPorts } from '@vers/device';
import type { ServerCalls } from '@vers/device-contract';
import {
  createDiskRulesFiles,
  createFolderLock,
  createSQLiteStorage,
  playShape,
} from '@vers/device-desktop';
import { createPlayStore } from '@vers/device/storage';
import { acceptProgramPages, serveDevice } from '@vers/link-worker';
import { openFile } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';

export interface ProgramParts extends Pick<
  PlayPorts,
  'app' | 'clock' | 'faults' | 'openGame' | 'session'
> {
  // the calls that the window's screens make by themselves
  readonly server: ServerCalls;

  // holds the whole save, and nothing else writes in it
  readonly folder: string;
  readonly openEngine: (path: string) => Engine;
  readonly importRules: (source: string) => Promise<unknown>;

  // each ends with the window
  readonly input: AsyncIterable<string>;
  readonly writeLine: (line: string) => void;
}

// The program beside the window: the device, on the files of one folder, until the window ends.
export async function startProgram(parts: ProgramParts): Promise<void> {
  const rulesFolder = join(parts.folder, 'rules');

  await mkdir(rulesFolder, { recursive: true });

  const play = parts.openEngine(join(parts.folder, 'play.db'));
  const opened = openFile(play, playShape);

  if (opened.kind !== 'opened') {
    throw new Error(`play.db can't open: ${opened.kind}`);
  }

  const lock = parts.openEngine(join(parts.folder, 'lock.db'));

  const host = createDeviceHost({
    app: parts.app,
    clock: parts.clock,
    faults: parts.faults,
    openGame: parts.openGame,
    session: parts.session,
    store: createPlayStore(createSQLiteStorage(play)),
    writer: createFolderLock(lock, parts.clock),
    rulesFiles: createDiskRulesFiles(rulesFolder, parts.importRules, createRulesSource(parts)),

    // the window says when it comes to the front, and Bun tells of no connection that came back
    wakes: { subscribe: () => () => {} },
  });

  const pages = acceptProgramPages(parts.writeLine, (port) => {
    serveDevice(port, { ...host.openPage(), server: parts.server });
  });

  const stop = new AbortController();

  const playing = host.run(stop.signal);

  for await (const line of parts.input) {
    pages.receive(line);
  }

  pages.close();
  stop.abort();

  await playing;

  opened.file.close();
  lock.close();
}
