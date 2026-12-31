interface Covered {
  readonly timeLeftMs: number;
  readonly repliedAtMs: number;
}

interface Start {
  readonly nowMs: number;

  // when play so far ends, or now for a tap with nothing playing
  readonly fromMs: number;

  // play that is saved and not delivered yet
  readonly usedMs: number;

  // the start's cost and the longest that its fight can run
  readonly lengthMs: number;
  readonly isRepeat: boolean;
}

// Returns when the start's cost begins, or null when the account can't cover the fight to its end.
export function findStartTime(covered: Covered, start: Start): number | null {
  // a repeat that wakes late skips the time that the account doesn't cover
  const unusedMs = Math.max(0, countCovered(covered, start.nowMs) - start.usedMs);
  const fromMs = start.isRepeat ? Math.max(start.fromMs, start.nowMs - unusedMs) : start.fromMs;
  const isCovered = start.usedMs + start.lengthMs <= countCovered(covered, fromMs + start.lengthMs);

  return isCovered ? fromMs : null;
}

const DAY_MS = 86_400_000;

function countCovered(covered: Covered, atMs: number) {
  return Math.min(DAY_MS, covered.timeLeftMs + atMs - covered.repliedAtMs);
}
