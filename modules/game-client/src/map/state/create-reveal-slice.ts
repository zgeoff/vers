import type { RevealSource } from '@vers/worldmap';

export interface RevealSlice {
  revealSources: null | ReadonlyArray<RevealSource>;
}

export function createRevealSlice(): RevealSlice {
  return {
    revealSources: null,
  };
}
