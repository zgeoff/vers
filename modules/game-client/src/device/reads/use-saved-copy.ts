import { useSyncExternalStore } from 'react';
import type { CopyState } from '../types';
import { useGameParts } from '../use-game-parts';

// how much of the game's own files this device holds
export function useSavedCopy(): CopyState {
  const copy = useGameParts().copy;

  return useSyncExternalStore(copy.subscribe, copy.read);
}
