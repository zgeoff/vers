import type { ItemLine } from '../items/types';

// what a fight starts an avatar with, as far as the screens read it
export interface Build {
  readonly lines: ReadonlyArray<ItemLine>;
  readonly skills: ReadonlyArray<{
    readonly leastMilli: number;
    readonly mostMilli: number;
    readonly attackMs: number;
  }>;
}
