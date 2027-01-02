import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import type { Engine } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import type { SaveFolder, SaveFolders } from '../save';

// Save folders on the disk, under one parent folder. It remembers which one is current.
export function createDiskFolders(parent: string) {
  let current: string | null = null;

  const folders: SaveFolders = {
    createEmpty: async () => {
      await mkdir(parent, { recursive: true });

      const name = await mkdtemp(join(parent, 'save-'));

      return openFolder(name);
    },
    makeCurrent: (folder) => {
      current = folder.name;

      return Promise.resolve();
    },
  };

  return { ...folders, openFolder, readCurrent: () => current };
}

function openFolder(name: string): SaveFolder {
  const engines = new Map<string, Engine>();

  const findPath = (file: string) => join(name, file);

  return {
    name,
    files: {
      open: (file) => {
        const opened = openBunEngine(findPath(file));

        const engine = {
          all: opened.all,
          close: () => {
            opened.close();
            engines.delete(file);
          },
        };

        engines.set(file, engine);

        return engine;
      },
      readBytes: (file) => {
        engines.get(file)?.all('PRAGMA wal_checkpoint(TRUNCATE)', []);

        return new Uint8Array(readFileSync(findPath(file)));
      },
      writeBytes: (file, bytes) => {
        writeFileSync(findPath(file), bytes);
      },
    },
    close: () => {
      for (const engine of engines.values()) {
        engine.close();
      }
    },
    remove: () => {
      for (const engine of engines.values()) {
        engine.close();
      }

      rmSync(name, { recursive: true, force: true });

      return Promise.resolve();
    },
  };
}
