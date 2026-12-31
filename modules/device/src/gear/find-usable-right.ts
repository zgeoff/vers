import { isUsableRight } from './is-usable-right';
import type { SavedRight } from './types';

export function findUsableRight(rights: ReadonlyArray<SavedRight>, itemID: string) {
  return rights.find((right) => right.itemID === itemID && isUsableRight(right));
}
