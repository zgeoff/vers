import type { PlayPorts } from '@vers/device';
import type { PlayEngine } from './types';

const RETRY_MS = 250;

// One program at a time plays from a save's folder. The lock is an open transaction on a file of its
// own, so the system frees it when the program that holds it dies.
export function createFolderLock(
  engine: PlayEngine,
  clock: Pick<PlayPorts['clock'], 'sleep'>,
): PlayPorts['writer'] {
  // the wait for the lock is this loop, so that a stop can end it
  engine.all('PRAGMA busy_timeout=0', []);

  return {
    runAsWriter: async (signal, run, onWait) => {
      let isWaiting = false;

      while (!signal.aborted) {
        if (takeLock(engine)) {
          try {
            await run();
          } finally {
            engine.all('ROLLBACK', []);
          }

          return;
        }

        if (!isWaiting) {
          isWaiting = true;

          onWait();
        }

        await clock.sleep(RETRY_MS);
      }
    },
  };
}

function takeLock(engine: PlayEngine) {
  try {
    engine.all('BEGIN IMMEDIATE', []);

    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && String(error.code).startsWith('SQLITE_BUSY')) {
      return false;
    }

    throw error;
  }
}
