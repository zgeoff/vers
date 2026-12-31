import type { ShownFrame } from '@vers/device-contract';

type Fighter = ShownFrame['fighters'][number];

export function buildMockFighter(overrides: Partial<Fighter> = {}): Fighter {
  return {
    id: 'avatar-0',
    kind: 'avatar',
    level: 1,
    lifeMilli: 200_000,
    maxLifeMilli: 200_000,
    next: { skillID: 'weapon', progressPerMille: 500, readyAtMs: 1500 },
    effects: [],
    ...overrides,
  };
}
