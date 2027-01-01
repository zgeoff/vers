import type { VersionHold } from './types';

export const VERSION_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

// When the days of replaced versions stopped. A hold that began before the days ran out again goes on
// from the one before it, because those versions were still good then.
export function pickHoldStart(hold: VersionHold) {
  const heldAtMs = hold.held_at_ms;
  const startedAtMs = hold.hold_started_at_ms;
  const endedAtMs = hold.hold_ended_at_ms;

  if (heldAtMs === null || startedAtMs === null || endedAtMs === null) {
    return heldAtMs ?? startedAtMs;
  }

  return heldAtMs < endedAtMs + VERSION_WINDOW_MS ? startedAtMs : heldAtMs;
}
