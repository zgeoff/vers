import type { OwnedRow } from '../live/items/types';

// a common sword that adds two points of damage
export function buildMockItem(overrides: Partial<OwnedRow['item']> = {}): OwnedRow['item'] {
  return {
    id: 'sword',
    base: 'rusty-sword',
    baseLines: [{ stat: 'fight/damage', amount: 2000 }],
    class: 'sword',
    rarity: 'common',
    slots: 2,
    affixes: [],
    madeFrom: [],
    ...overrides,
  };
}
