import type { PlayMoment, RunningFight } from './types';

// the server takes at most this much play from one time away
const OFFLINE_BUDGET_MS = 24 * 60 * 60_000;

// a reopening may lose the attempt that its catch-up can't finish, which ran for at most 72.5
// seconds in 279 fights, and a gap too short to catch up on
const REOPENING_LOSS_MS = 90_000;

// play since the last save
const UNSAVED_MS = 5000;

// Time away earns what the same time open would, so the play kept since a fight was seen running
// covers the time since, but for what each reopening may lose.
export function collectAwayViolations(
  running: Readonly<RunningFight>,
  now: Readonly<Pick<PlayMoment, 'atMs' | 'keptPlayMs'>>,
): ReadonlyArray<string> {
  const passedMs = now.atMs - running.atMs;
  const playedMs = now.keptPlayMs - running.keptPlayMs;

  const owedMs =
    Math.min(passedMs, OFFLINE_BUDGET_MS) - running.reopenings * REOPENING_LOSS_MS - UNSAVED_MS;

  return playedMs < owedMs
    ? [`${passedMs / 1000} s passed in a running fight and only ${playedMs / 1000} s was played`]
    : [];
}
