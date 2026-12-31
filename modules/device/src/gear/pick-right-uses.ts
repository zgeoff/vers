import { findUsableRight } from './find-usable-right';
import type { RightUses, SavedRight } from './types';

export function pickRightUses(
  rights: ReadonlyArray<SavedRight>,
  before: ReadonlyArray<string>,
  after: ReadonlyArray<string>,
): RightUses {
  const pickIDs = (itemIDs: ReadonlyArray<string>) =>
    itemIDs.flatMap((itemID) => findUsableRight(rights, itemID)?.rightID ?? []);

  return {
    usedIDs: pickIDs(after),
    retiredIDs: pickIDs(before.filter((itemID) => !after.includes(itemID))),
  };
}
