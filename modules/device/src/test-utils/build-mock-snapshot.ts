import type { ShownStage } from '../types';

export function buildMockSnapshot(overrides: Partial<ShownStage['frame']>): ShownStage['frame'] {
  return {
    atMs: 0,
    encounter: { progress: '0 of 1 waves cleared', enemiesLeft: 1, win: null },
    total: { xp: 0, drops: [], figures: [] },
    fighters: [],
    ...overrides,
  };
}
