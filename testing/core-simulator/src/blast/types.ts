import type { Step } from '../steps/step-schema';

type BlastLimit = { readonly runs: number } | { readonly minutes: number };

export interface BlastInput {
  // the first run's seed. Each later run takes the next one
  readonly seed: number;
  readonly limit: BlastLimit;
}

export interface BlastRun {
  readonly seed: number;

  // how often each kind of step took effect
  readonly effects: Readonly<Record<string, number>>;
  readonly failure: BlastFailure | null;
}

export interface BlastFailure {
  // 'crash' when the world itself threw, which no rule names
  readonly broke: string;
  readonly when: 'at-rest' | 'crash' | 'during-play';
  readonly steps: ReadonlyArray<Step>;
  readonly detail: string;
}
