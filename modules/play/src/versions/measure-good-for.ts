import type { VersionHold } from './types';

const VERSION_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export function measureGoodFor(replacedAtMs: number | null, hold: VersionHold, nowMs: number) {
  if (replacedAtMs === null || hold.held_at_ms !== null) {
    return VERSION_WINDOW_MS;
  }

  const startedAtMs = Math.max(replacedAtMs, hold.hold_ended_at_ms ?? 0);

  return Math.max(0, startedAtMs + VERSION_WINDOW_MS - nowMs);
}
