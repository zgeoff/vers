import type { RollStream } from './types';

interface WeightedEntry<T> {
  readonly value: T;
  readonly weight: number;
}

export function pickWeighted<T>(rolls: RollStream, entries: ReadonlyArray<WeightedEntry<T>>): T {
  let total = 0;

  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.weight) || entry.weight < 1) {
      throw new RangeError('Weights must be whole numbers from 1');
    }

    total += entry.weight;
  }

  const roll = rolls.rollRange(0, total - 1);
  let cumulative = 0;

  const picked = entries.find((entry) => {
    cumulative += entry.weight;

    return roll < cumulative;
  });

  if (!picked) {
    throw new RangeError('A weighted pick must land on an entry');
  }

  return picked.value;
}
