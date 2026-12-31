import type { SavedRight } from '../gear/types';

// A right goes back once the game has the last use of it. One that got no answer was never used, and
// the game may have given it.
export function isRightDue(right: SavedRight, storedPosition: number) {
  return (
    right.state === 'asked' ||
    ((right.state === 'retired' || right.state === 'returning') &&
      (right.lastPosition ?? 0) <= storedPosition)
  );
}
