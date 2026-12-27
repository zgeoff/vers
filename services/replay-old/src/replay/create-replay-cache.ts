import type { SimulationDriver } from '@vers/idle-core';
import { ignoreRejection } from '@zgeoff/std';
import { LRUCache } from 'lru-cache';

export const REPLAY_CACHE_CAP = 512;

interface CachedReplayStream {
  readonly driver: SimulationDriver;
  readonly emittedCount: number;
  readonly lastHash: string;
}

export interface ReplayCache {
  readonly get: (activityID: string) => CachedReplayStream | undefined;
  readonly remove: (activityID: string) => void;
  readonly set: (activityID: string, entry: Readonly<CachedReplayStream>) => void;
  readonly stopAll: () => void;
}

export function createReplayCache(
  cap: number = REPLAY_CACHE_CAP,
  onStopError: (error: unknown) => void = printDriverStopError,
): ReplayCache {
  const stopDriver = async (driver: SimulationDriver): Promise<void> => {
    try {
      await driver.stop();
    } catch (error) {
      try {
        onStopError(error);
      } catch {
        printDriverStopError(error);
      }
    }
  };

  // Replacement is excluded here: a re-set entry may reuse the displaced entry's driver, so the
  // set path below decides whether the old driver actually stops.
  const entries = new LRUCache<string, CachedReplayStream>({
    dispose: (entry, _activityID, reason) => {
      if (reason !== 'set') {
        ignoreRejection(stopDriver(entry.driver), 'stopDriver hands its failure to onStopError');
      }
    },
    max: cap,
  });

  const set = (activityID: string, entry: Readonly<CachedReplayStream>): void => {
    const replaced = entries.peek(activityID);

    entries.set(activityID, entry);

    if (replaced !== undefined && replaced.driver !== entry.driver) {
      ignoreRejection(stopDriver(replaced.driver), 'stopDriver hands its failure to onStopError');
    }
  };

  return {
    get: (activityID) => entries.get(activityID),
    remove: (activityID) => {
      entries.delete(activityID);
    },
    set,
    stopAll: () => {
      entries.clear();
    },
  };
}

function printDriverStopError(error: unknown): void {
  console.error('[service-replay] replay cache driver stop failed', error);
}
