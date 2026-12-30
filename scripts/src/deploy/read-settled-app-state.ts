import { setTimeout as sleep } from 'node:timers/promises';
import { hasPendingHealthCheck } from './has-pending-health-check';
import { readAppState } from './read-app-state';
import type { AppState } from './types';

// A check's first run lands within its grace period plus one interval, 25 s for the fleet's
// 10 s grace and 15 s interval, so a minute covers a machine that woke just before the read.
const SETTLE_ATTEMPTS = 12;
const SETTLE_DELAY_MS = 5000;

interface ReadSettledAppStateOptions {
  readonly readState?: (app: string) => Promise<AppState>;
  readonly delayMs?: number;
}

export async function readSettledAppState(
  app: string,
  options?: ReadSettledAppStateOptions,
): Promise<AppState> {
  const readState = options?.readState ?? readAppState;
  const delayMs = options?.delayMs ?? SETTLE_DELAY_MS;

  let state = await readState(app);

  for (let attempt = 1; attempt < SETTLE_ATTEMPTS && hasPendingHealthCheck(state); attempt += 1) {
    await sleep(delayMs);

    state = await readState(app);
  }

  return state;
}
