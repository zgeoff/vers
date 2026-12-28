import type { SavedClose } from '../types';

export function updateClose(
  close: SavedClose,
  change: Partial<Pick<SavedClose, 'state' | 'seen'>>,
): SavedClose {
  return { ...close, ...change };
}
