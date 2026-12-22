import { collectAwayViolations } from './collect-away-violations';
import type { RunningFight } from './types';

interface LastTabMoment {
  readonly atMs: number;
  readonly isFighting: boolean;
  readonly isRetryOn: boolean;
  readonly keptPlayMs: number;
  readonly lostFights: number;
}

// a loss ends the play when auto-retry is off, and nothing is owed for the time after it
export function collectRestAwayViolations(
  running: Readonly<RunningFight>,
  now: LastTabMoment,
): ReadonlyArray<string> {
  const isEndedByLoss = !now.isFighting && !now.isRetryOn && now.lostFights > running.lostFights;

  return isEndedByLoss
    ? []
    : collectAwayViolations({ ...running, reopenings: running.reopenings + 1 }, now);
}
