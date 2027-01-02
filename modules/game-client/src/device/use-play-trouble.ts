import { useSyncExternalStore } from 'react';
import type { PlayTrouble } from './types';
import { useGameParts } from './use-game-parts';

export function usePlayTrouble(): PlayTrouble | null {
  const trouble = useGameParts().play.trouble;

  return useSyncExternalStore(trouble.subscribe, trouble.read);
}
