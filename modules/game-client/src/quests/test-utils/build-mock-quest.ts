import type { ShownQuest } from '../types';

// a quest that the player can take
export function buildMockQuest(overrides: Partial<ShownQuest> = {}): ShownQuest {
  return {
    questID: 'five-wolves',
    title: 'Kill 5 wolves',
    gold: 25,
    state: 'open',
    task: { kind: 'kills', amount: 5, kills: 0 },
    ...overrides,
  };
}
