import type { Removals } from './types';

// Raises the number of each feature that went, so the kit clears its rows before the name is used
// again.
export function countRemovals(previous: Removals, gone: ReadonlyArray<string>): Removals {
  const counted = { ...previous };

  for (const name of gone) {
    counted[name] = (counted[name] ?? 0) + 1;
  }

  return Object.fromEntries(
    Object.keys(counted)
      .toSorted()
      .map((name) => [name, counted[name] ?? 0]),
  );
}
