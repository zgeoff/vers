import type { VersionHold } from './types';

const VERSION_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export function measureGoodFor(replacedAtMs: number | null, hold: VersionHold, nowMs: number) {
  if (replacedAtMs === null) {
    return VERSION_WINDOW_MS;
  }

  const endsAtMs = replacedAtMs + VERSION_WINDOW_MS;

  if (hold.held_at_ms !== null && hold.held_at_ms < endsAtMs) {
    return VERSION_WINDOW_MS;
  }

  // a hold gives no days back to a version whose days were up before it began
  const startedAtMs =
    hold.hold_started_at_ms !== null && hold.hold_started_at_ms < endsAtMs
      ? Math.max(replacedAtMs, hold.hold_ended_at_ms ?? 0)
      : replacedAtMs;

  return Math.max(0, startedAtMs + VERSION_WINDOW_MS - nowMs);
}
