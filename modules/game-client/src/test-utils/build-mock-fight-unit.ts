import type { FightUnit } from '../fight/types';

export function buildMockFightUnit(overrides: Partial<FightUnit> = {}): FightUnit {
  return {
    attackName: 'Attack',
    attackSpeed: 1,
    effects: [],
    hits: [],
    id: 'unit',
    isAlive: true,
    lastAttackTime: 0,
    level: 1,
    life: 30,
    maxLife: 30,
    name: 'Unit',
    ...overrides,
  };
}
