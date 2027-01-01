import type { ItemWords } from '../items';

export type RunRewards =
  | { readonly kind: 'reading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'lost' | 'stored' | 'unsent' }
  | { readonly kind: 'read'; readonly items: ReadonlyArray<ItemWords> };

export interface FightOutcome {
  // a fight that ran too long is stopped
  readonly kind: 'cleared' | 'fell' | 'stopped';

  // how far the fight came, in its own words, or null when nothing says it
  readonly ending: string | null;

  // null until it is known
  readonly xp: number | null;
  readonly rewards: RunRewards;
}

export interface FightHit {
  readonly id: string;
  readonly amount: number;

  // what an effect takes, tick by tick
  readonly isSmall: boolean;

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

  // what the swing bar calls the attack that it times
  readonly attackName: string;

  // the effects at work on the unit
  readonly effects: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly kind: 'buff' | 'debuff';
  }>;

  // the ones whose numbers still float
  readonly hits: ReadonlyArray<FightHit>;
}
