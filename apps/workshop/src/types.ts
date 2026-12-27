import type { StageOutcome } from '@vers/fight';

export type End = 'won' | NonNullable<StageOutcome['cause']>;

export type Estimate = { value: number; margin: number } | { value: null; reason: string };

export interface DamageDone<Points> {
  readonly by: string;
  readonly from: string;
  readonly points: Points;
}

export interface Sample {
  readonly end: End;
  readonly seconds: number;
  readonly lifeLeftPercent: number;
  readonly chargedMs: number;
  readonly xp: number;
  readonly drops: number;
  readonly damage: ReadonlyArray<DamageDone<number>>;
}

export interface Code {
  readonly commit: string | null;
  readonly rulesHash: string;
}
