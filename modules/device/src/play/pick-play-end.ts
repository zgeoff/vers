import { DAY_MS } from './constants';

interface Delivered {
  readonly timeLeftMs: number | null;
  readonly undeliveredMs: number;
}

interface OpenFight {
  // when the fight began
  readonly playedUntilMs: number;

  // the longest that it can last, and so the next one
  readonly lengthMs: number;
}

// How long play goes on at least, if nothing is delivered. The last fight starts by then, to within
// the time that a start costs, and runs past it. A day of play is the most that can wait, and time
// alone makes no more room. Null with no limit.
export function pickPlayEnd(account: Delivered, fight: OpenFight): number | null {
  if (account.timeLeftMs === null) {
    return null;
  }

  return fight.playedUntilMs + DAY_MS - account.undeliveredMs - fight.lengthMs;
}
