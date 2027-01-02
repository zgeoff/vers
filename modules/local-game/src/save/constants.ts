import type { SavedName } from './types';

export const SAVED_NAMES = [
  'features.db',
  'game.db',
  'save.db',
] as const satisfies ReadonlyArray<SavedName>;
