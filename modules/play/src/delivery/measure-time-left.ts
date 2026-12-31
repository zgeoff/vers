import type { PlayTables } from '../tables/play.generated';

type Meter = Pick<PlayTables['play_writers'], 'time_left_at_ms' | 'time_left_ms' | 'time_rate'>;

const FIRST_MS = 60_000;

// The meter fills as real time passes. A clock that goes back never empties it.
export function measureTimeLeft(
  meter: Meter | undefined,
  dayLimitMs: number | null,
  nowMs: number,
): number | null {
  if (dayLimitMs === null) {
    return null;
  }

  const passedMs = meter ? Math.max(0, nowMs - meter.time_left_at_ms) * meter.time_rate : 0;

  return Math.min(dayLimitMs, (meter?.time_left_ms ?? FIRST_MS) + passedMs);
}
