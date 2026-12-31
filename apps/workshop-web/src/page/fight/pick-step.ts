import type { ExplainAnswer } from '@vers/workshop-contract';
import type { Spot } from './types';

type Direction = 'back' | 'forward';

// One moment back or forward, even when several share a time. After the last moment comes the end
// of the fight. Null at either end.
export function pickStep(
  fight: Pick<ExplainAnswer, 'moments' | 'seconds'>,
  spot: Spot,
  direction: Direction,
): Spot | null {
  const latest = fight.moments[spot.count - 1]?.atSeconds ?? 0;

  // a clock past the latest moment goes back to it first
  if (direction === 'back' && spot.atSeconds > latest) {
    return { atSeconds: latest, count: spot.count };
  }

  const count = spot.count + (direction === 'back' ? -1 : 1);

  if (count < 0) {
    return null;
  }

  if (count > fight.moments.length) {
    return spot.atSeconds < fight.seconds ? { ...spot, atSeconds: fight.seconds } : null;
  }

  return { atSeconds: fight.moments[count - 1]?.atSeconds ?? 0, count };
}
