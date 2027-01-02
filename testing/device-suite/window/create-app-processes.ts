import { waitFor } from '@zgeoff/testing';
import { listAppProcesses } from './list-app-processes';
import { probeAppName } from './probe-app-name';

interface AppProcesses {
  // ends each one whose path matches at once, as a crash does
  readonly kill: (wanted: RegExp) => Promise<void>;
  readonly waitUntilRuns: (wanted: RegExp) => Promise<void>;
  readonly waitUntilClosed: () => Promise<void>;
}

// The running programs of the apps in one test's folder.
export function createAppProcesses(folder: string): AppProcesses {
  return {
    kill: async (wanted) => {
      const found = await listAppProcesses(folder);

      for (const one of found.filter((running) => wanted.test(running.path))) {
        killProcess(one.id);
      }
    },
    waitUntilRuns: (wanted) =>
      waitFor(async () => {
        const found = await listAppProcesses(folder);

        if (!found.some((one) => wanted.test(one.path))) {
          throw new Error(`No ${String(wanted)} in ${JSON.stringify(found)}`);
        }
      }),
    waitUntilClosed: () =>
      waitFor(async () => {
        const found = await listAppProcesses(folder);

        if (found.length > 0) {
          throw new Error(`The app still runs: ${JSON.stringify(found)}`);
        }

        // A start that finds the name taken asks its owner to come forward. An owner that is gone
        // can't answer, and the start then fails and opens nothing.
        const isNameTaken = await probeAppName();

        if (isNameTaken) {
          throw new Error('The app is gone, and its name is still taken');
        }
      }),
  };
}

function killProcess(id: number) {
  try {
    process.kill(id, 'SIGKILL');
  } catch (error) {
    // the program ends by itself once its window is gone
    if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
      throw error;
    }
  }
}
