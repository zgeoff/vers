import assert from 'node:assert/strict';
import type { ServiceName } from './types';

// Keeps which services stopped, and starts each one again when a caller needs it.
export function createRestarts() {
  const launches = new Map<ServiceName, () => Promise<void>>();
  const interrupted = new Set<ServiceName>();

  const restarts: Array<ServiceName> = [];
  let recovering: Promise<void> | undefined;

  const restartStopped = async () => {
    for (const service of interrupted) {
      const launch = launches.get(service);

      assert.ok(launch);

      await launch();

      restarts.push(service);
      interrupted.delete(service);
    }
  };

  return {
    launches,
    interrupted,
    restarts,

    // two steps can meet the same stopped service, and it starts once for both
    recover: async () => {
      if (interrupted.size === 0) {
        return false;
      }

      recovering ??= restartStopped();

      try {
        await recovering;
      } finally {
        recovering = undefined;
      }

      return true;
    },
  };
}
