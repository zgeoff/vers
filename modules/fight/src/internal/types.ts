import type { Json } from '@vers/canonical-json';
import type { Answer, FightEvent, FightView, Skill } from '../types';

export interface Work {
  entries: number;
  calls: number;
  sequences: number;
}

export interface Reaction {
  readonly answer: Answer<Json>;
  readonly applyState: () => void;
}

export interface Copy {
  readonly id: string;
  readonly react: (event: FightEvent, view: FightView) => Reaction | null;
  readonly isActive: () => boolean;
  wake: Booking | null;
}

export interface Fighter {
  readonly id: string;
  readonly side: 0 | 1;
  readonly kind: string;
  readonly level: number;
  readonly xp: number;
  readonly stats: ReadonlyMap<string, number>;
  readonly skills: ReadonlyArray<Skill>;
  readonly maxLifeMilli: number;
  lifeMilli: number;
  hears: boolean;
  copies: Array<Copy>;
  skill: number;
  readyAtUs: number | null;
  use: Booking | null;
}

export interface Booking {
  readonly atUs: number;
  readonly priority: number;
  readonly order: number;
  readonly act: () => void;
}
