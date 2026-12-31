import { isUsableRight } from '../gear/is-usable-right';
import type { RightUses, SavedRight } from '../gear/types';

// null when a used right is on its way back to the game
export function updateRightUses(
  rights: ReadonlyArray<SavedRight>,
  uses: RightUses,
  lastPosition: number,
): ReadonlyArray<SavedRight> | null {
  const usable = new Set(
    rights.filter((right) => isUsableRight(right)).map((right) => right.rightID),
  );

  if (!uses.usedIDs.every((rightID) => usable.has(rightID))) {
    return null;
  }

  return rights.map((right): SavedRight => {
    if (uses.usedIDs.includes(right.rightID)) {
      return { ...right, state: 'ready', lastPosition: null };
    }

    return uses.retiredIDs.includes(right.rightID) && right.state === 'ready'
      ? { ...right, state: 'retired', lastPosition }
      : right;
  });
}
