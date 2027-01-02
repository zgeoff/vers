import { waitFor } from '@zgeoff/testing';
import { listAppProcesses } from './list-app-processes';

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
        process.kill(one.id, 'SIGKILL');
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
      }),
  };
}
