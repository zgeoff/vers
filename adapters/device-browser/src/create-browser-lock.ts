import type { PlayPorts } from '@vers/device';

type RunAsWriter = PlayPorts['writer']['runAsWriter'];

// One worker at a time plays on a save. The browser frees the lock when the worker that holds it
// dies, and keeps it while that worker is only frozen.
export function createBrowserLock(
  name: string,
  locks: Pick<LockManager, 'request'>,
): PlayPorts['writer'] {
  const runIfFree: PlayPorts['writer']['runIfFree'] = (run) =>
    locks.request(name, { ifAvailable: true }, async (lock) => {
      if (lock) {
        await run();
      }

      return lock !== null;
    });

  const runInTurn = async (signal: AbortSignal, run: () => Promise<void>) => {
    let isRunning = false;

    try {
      await locks.request(name, { signal }, () => {
        isRunning = true;

        return run();
      });
    } catch (error) {
      // a stop during the wait ends the request with a throw
      if (isRunning || !signal.aborted) {
        throw error;
      }
    }
  };

  const runAsWriter: RunAsWriter = async (signal, run, onWait) => {
    const hasRun = await runIfFree(run);

    if (hasRun) {
      return;
    }

    onWait();

    await runInTurn(signal, run);
  };

  return { runAsWriter, runIfFree };
}
