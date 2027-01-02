import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { writeWholeFile } from './write-whole-file';

interface FolderBuilds {
  // the newest whole build that is newer than the one that runs, and null without one
  readonly readNewer: () => number | null;

  // adds a build whose folder the caller fills, and which counts only once it is whole
  readonly add: (build: number, fill: (folder: string) => Promise<void>) => Promise<void>;

  // the window opens the chosen build in place of an older one
  readonly choose: (build: number) => void;
  readonly removeOld: () => void;
}

// The builds of the app that it has downloaded, each in a folder named after its number.
export function createFolderBuilds(root: string, own: number): FolderBuilds {
  const readNames = () => (existsSync(root) ? readdirSync(root) : []);

  const readNewer = () => {
    const newer = readNames()
      .filter((name) => /^\d+$/u.test(name))
      .map(Number)
      .filter((build) => build > own);

    return newer.length === 0 ? null : Math.max(...newer);
  };

  return {
    readNewer,
    add: async (build, fill) => {
      const part = join(root, `${build}.part`);

      rmSync(part, { recursive: true, force: true });
      mkdirSync(part, { recursive: true });

      try {
        await fill(part);

        renameSync(part, join(root, String(build)));
      } catch (error) {
        // on a full disk, the saves need the room back
        rmSync(part, { recursive: true, force: true });
        throw error;
      }
    },
    choose: (build) => {
      writeWholeFile(join(root, 'current.txt'), String(build));
    },
    removeOld: () => {
      const kept = new Set(['current.txt', String(own), String(readNewer())]);

      for (const name of readNames().filter((found) => !kept.has(found))) {
        rmSync(join(root, name), { recursive: true, force: true });
      }
    },
  };
}
