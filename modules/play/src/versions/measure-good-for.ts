import { VERSION_WINDOW_MS, pickHoldStart } from './pick-hold-start';
import type { VersionHold } from './types';

export function measureGoodFor(replacedAtMs: number | null, hold: VersionHold, nowMs: number) {
  if (replacedAtMs === null) {
    return VERSION_WINDOW_MS;
  }

  // a hold gives no days back to a version whose days were up before it began
  const startedAtMs = pickHoldStart(hold);
  const isPaused = startedAtMs !== null && startedAtMs < replacedAtMs + VERSION_WINDOW_MS;

  if (isPaused && hold.held_at_ms !== null) {
    return VERSION_WINDOW_MS;
  }

  const countsFromMs = isPaused ? Math.max(replacedAtMs, hold.hold_ended_at_ms ?? 0) : replacedAtMs;

  return Math.max(0, countsFromMs + VERSION_WINDOW_MS - nowMs);
}
