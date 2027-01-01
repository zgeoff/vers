import type { AvatarID } from '@vers/ledger-contract';
import { ReplacedError } from '@vers/sqlite';
import { recordRetry } from './record-payment';
import type { Pass, Wait } from './types';

// failures in a row for one avatar before an agent hears of it
const ALERT_AFTER = 5;

interface Parts {
  readonly now: () => number;
  readonly fightsAtOnce: number;
  readonly readPending: () => ReadonlyArray<AvatarID>;
  readonly runPass: (id: AvatarID) => Promise<Pass>;
  readonly schedule: (delayMs: number, resume: () => void) => () => void;
  readonly runBackground: (label: string, work: () => Promise<void>) => void;
  readonly reportFault: (id: AvatarID, error: unknown) => void;
}

interface Retry {
  readonly reason: Wait;
  readonly delayMs: number;
}

export function startSettler(parts: Parts) {
  if (!Number.isSafeInteger(parts.fightsAtOnce) || parts.fightsAtOnce < 1) {
    throw new RangeError('Expected a positive fight limit');
  }

  const ready = new Set(parts.readPending());
  const running = new Set<AvatarID>();
  const woken = new Set<AvatarID>();
  const timers = new Map<AvatarID, () => void>();
  const retries = new Map<AvatarID, Retry>();

  // failures in a row, which a busy replay service neither adds to nor ends
  const failures = new Map<AvatarID, number>();

  // the avatars whose run of failures has thrown
  const thrown = new Set<AvatarID>();

  let stopped = false;

  const stop = () => {
    stopped = true;

    for (const cancel of timers.values()) {
      cancel();
    }

    timers.clear();
    ready.clear();
    retries.clear();
    woken.clear();
  };

  const wake = (id: AvatarID) => {
    if (stopped || timers.has(id)) {
      return;
    }

    if (running.has(id)) {
      woken.add(id);

      return;
    }

    ready.add(id);

    dispatch();
  };

  const dispatch = () => {
    for (const id of ready) {
      if (running.size >= parts.fightsAtOnce) {
        break;
      }

      ready.delete(id);
      running.add(id);
      parts.runBackground(`settle ${id}`, () => run(id));
    }
  };

  const run = async (id: AvatarID) => {
    if (stopped) {
      running.delete(id);

      return;
    }

    let result: Pass;

    try {
      result = await parts.runPass(id);
    } catch (error) {
      if (error instanceof ReplacedError) {
        stop();
      }

      // the fifth in a row is the next one that an agent hears of
      if (!stopped && !thrown.has(id)) {
        thrown.add(id);
        parts.reportFault(id, error);
      }

      result = 'stopped';
    }

    if (stopped) {
      running.delete(id);

      return;
    }

    const again = woken.delete(id);

    if (result === 'busy' || result === 'unknown' || result === 'stopped') {
      const retry = pickRetry(result, retries.get(id));

      if (result !== 'busy') {
        const count = (failures.get(id) ?? 0) + 1;

        failures.set(id, count);

        if (count === ALERT_AFTER) {
          // the time makes each run of failures an issue of its own in the error backend
          const at = new Date(parts.now()).toISOString();

          const what = `Avatar ${id} has failed to settle ${count} times in a row`;

          parts.reportFault(id, new Error(`${what} at ${at}: ${result}`));
        }
      }

      recordRetry(result);

      retries.set(id, retry);

      const cancel = parts.schedule(retry.delayMs, () => {
        timers.delete(id);

        wake(id);
      });

      timers.set(id, cancel);
      woken.delete(id);
    } else {
      retries.delete(id);
      failures.delete(id);
      thrown.delete(id);

      if (again || result === 'settled' || result === 'moved') {
        ready.add(id);
      }
    }

    running.delete(id);

    dispatch();
  };

  dispatch();

  return { wake, stop };
}

function pickRetry(reason: Wait, previous: Retry | undefined): Retry {
  if (reason === 'busy') {
    return { reason, delayMs: 1000 };
  }

  const firstMs = reason === 'unknown' ? 10_000 : 60_000;
  const limitMs = reason === 'unknown' ? 300_000 : 3_600_000;
  const delayMs = previous?.reason === reason ? Math.min(previous.delayMs * 2, limitMs) : firstMs;

  return { reason, delayMs };
}
