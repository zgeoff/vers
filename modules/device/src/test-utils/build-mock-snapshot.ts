import type { ShownStage } from '../types';

export function buildMockSnapshot(overrides: Partial<ShownStage['frame']>): ShownStage['frame'] {
  return {
    atMs: 0,
    encounter: { kind: 'waves', group: 0, groups: 1 },
    total: { xp: 0, drops: [], figures: [] },
    fighters: [],
    ...overrides,
  };
}
