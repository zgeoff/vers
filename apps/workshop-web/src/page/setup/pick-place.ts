import type { ShowAnswer } from '@vers/workshop-contract';
import type { Setup } from '../state';

// A draft may lack the pool or the activity that was picked for the draft before it.
export function pickPlace(setup: Setup, shown: ShowAnswer) {
  const pools = shown.pools.map((pool) => pool.id);

  return {
    pool: pools.includes(setup.pool) ? setup.pool : (pools[0] ?? ''),
    activity: shown.activities.includes(setup.activity)
      ? setup.activity
      : (shown.activities[0] ?? ''),
  };
}
