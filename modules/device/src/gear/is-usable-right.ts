import type { SavedRight } from './types';

// An item that was just taken off can go back on with no connection, until its right goes back.
export function isUsableRight(right: SavedRight) {
  return right.state === 'ready' || right.state === 'retired';
}
