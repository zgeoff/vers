import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Engine } from '@vers/sqlite';
import { openBunEngine } from './open-bun-engine';

// One save's own folder on the disk, which is there already.
export function openSaveFolder(name: string) {
  const engines = new Map<string, Engine>();

  const findPath = (file: string) => join(name, file);

  return {
    name,
    files: {
      open: (file: string) => {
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
      readBytes: (file: string) => {
        engines.get(file)?.all('PRAGMA wal_checkpoint(TRUNCATE)', []);

        return new Uint8Array(readFileSync(findPath(file)));
      },
      writeBytes: (file: string, bytes: Uint8Array) => {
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
