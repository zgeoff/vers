import type { ItemWords } from '../items';

export type RunRewards =
  | { readonly kind: 'reading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'lost' | 'stored' | 'unsent' }
  | { readonly kind: 'read'; readonly items: ReadonlyArray<ItemWords> };

export interface FightOutcome {
  readonly kind: 'cleared' | 'fell';

  // null until it is known
  readonly xp: number | null;
  readonly rewards: RunRewards;
}

export interface FightHit {
  readonly id: string;
  readonly amount: number;

  // its place beside the other hits on the unit
  readonly lane: number;
}

export interface FightUnit {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly life: number;
  readonly maxLife: number;
  readonly isAlive: boolean;
  readonly attackSpeed: number;
  readonly lastAttackTime: number;

  // the ones whose numbers still float
  readonly hits: ReadonlyArray<FightHit>;
}
