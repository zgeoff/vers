import type { SavedClose } from '../types';

export function keepClose(close: SavedClose) {
  return !close.seen || !(close.state === 'paid' || close.state === 'lost');
}
