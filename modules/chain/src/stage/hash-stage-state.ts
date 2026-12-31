import { hashCanonical } from '@vers/canonical-json';

interface StageState {
  readonly atMs: number;
  readonly drops: ReadonlyArray<{ readonly enemy: string; readonly count: number }>;
  readonly end: 'running' | 'won' | 'defeated';
  readonly groups: number;
  readonly life: ReadonlyArray<number>;
  readonly rng: string;
  readonly xp: number;
}

export function hashStageState(state: StageState): string {
  const drops = state.drops;

  if (
    !Number.isSafeInteger(state.atMs) ||
    state.atMs < 0 ||
    !['running', 'won', 'defeated'].includes(state.end) ||
    typeof state.rng !== 'string' ||
    !/^[0-9a-f]{32}$/u.test(state.rng) ||
    !Number.isSafeInteger(state.groups) ||
    state.groups < 1 ||
    !Number.isSafeInteger(state.xp) ||
    !Array.isArray(state.life) ||
    state.life.length === 0 ||
    state.life.length > 8 ||
    !state.life.every((life: number) => Number.isSafeInteger(life) && life >= 0) ||
    !Array.isArray(state.drops)
  ) {
    throw new TypeError('Invalid stage state');
  }

  let previous = '';

  for (const drop of drops) {
    if (
      typeof drop.enemy !== 'string' ||
      drop.enemy <= previous ||
      !Number.isSafeInteger(drop.count) ||
      drop.count < 1
    ) {
      throw new TypeError('Expected positive drop counts in enemy order');
    }

    previous = drop.enemy;
  }

  return hashCanonical('stage-state', {
    atMs: state.atMs,
    drops,
    end: state.end,
    groups: state.groups,
    life: state.life,
    rng: state.rng,
    xp: state.xp,
  });
}
