import type { ShownStage } from '../types';

export function buildMockSnapshot(overrides: Partial<ShownStage['frame']>): ShownStage['frame'] {
  return {
    atMs: 0,
    encounter: { group: 0, progress: '0 of 1 waves cleared' },
    total: { xp: 0, drops: [], figures: [] },
    fighters: [],
    ...overrides,
  };
}
