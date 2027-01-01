import type { Json } from '@vers/canonical-json';
import type { Figure } from '@vers/report';
import type { NameIn, StatLine, StatName } from '@vers/stats';
import type { z } from 'zod/mini';
import type * as kinds from './encounters/index';

export interface FightEffect {
  readonly id: string;
  readonly stats: ReadonlyArray<string>;
}

export type CreateStage = (
  effects: ReadonlyArray<FightEffect>,
  input: StageInput,
  options?: StageOptions,
) => Stage;

export interface Stage {
  readonly advance: (
    untilMs: number,
  ) => ReadonlyArray<{ readonly atMs: number; readonly result: string }>;
  readonly readOutcome: () => StageOutcome;
  readonly readSnapshot: () => StageSnapshot;
}

export interface StageInput {
  readonly avatars: ReadonlyArray<{ readonly build: Build; readonly condition: StageCondition }>;
  readonly encounter: EncounterDefinition;
  readonly seed: string;
  readonly maximumMs: number;
}

export interface FighterSetup {
  readonly level: number;
  readonly lines: ReadonlyArray<StatLine>;
  readonly skills: ReadonlyArray<Skill>;
}

export type Build = FighterSetup;

export interface EnemySetup extends FighterSetup {
  readonly kind: string;
  readonly xp: number;
}

type Kind = ReturnType<(typeof kinds)[keyof typeof kinds]>;

// what a start saves: a union with one arm for each kind in the list
export type EncounterDefinition = ReturnType<Kind['roll']>;

// what an activity says of its fight, one arm for each kind too
export type EncounterPolicy = Readonly<z.output<ReturnType<Kind['buildPolicy']>>>;

export interface StageCondition {
  readonly lifeMilli: number;
}

export interface StageOutcome {
  readonly end: 'defeated' | 'running' | 'won';
  readonly cause: 'death' | 'event-limit' | 'time-limit' | null;
  readonly atMs: number;
  readonly total: StageTally;
}

export interface StageTally {
  readonly xp: number;
  readonly drops: ReadonlyArray<{ readonly enemy: string; readonly count: number }>;
  readonly figures: ReadonlyArray<Figure>;
}

export interface StageSnapshot {
  readonly atMs: number;
  readonly encounter: EncounterView;
  readonly fighters: ReadonlyArray<FighterSnapshot>;
  readonly total: StageTally;
}

export interface EncounterView {
  // in the words of the kind, such as "1 of 4 waves cleared"
  readonly progress: string;

  // those of the whole fight that still live or have yet to come
  readonly enemiesLeft: number;

  // in the words of the kind, how the avatar won, such as "Every wave is down". Null until it does
  readonly win: string | null;
}

export interface FighterSnapshot {
  readonly id: FighterID;
  readonly kind: string;
  readonly level: number;
  readonly lifeMilli: number;
  readonly maxLifeMilli: number;
  readonly next: {
    readonly skillID: string;
    readonly progressPerMille: number;
    readonly readyAtMs: number | null;
  };
  readonly effects: ReadonlyArray<{ readonly id: string; readonly wakesAtMs: number | null }>;
}

export interface StageOptions {
  readonly onMoment?: (moment: FightMoment) => void;
}

export type FightMoment = { readonly atUs: number } & (
  | { readonly kind: 'enemies-arrived'; readonly group: number }
  | { readonly kind: 'skill-used'; readonly by: FighterID; readonly skill: string }
  | { readonly kind: 'hit-finished'; readonly hit: Hit; readonly lost: LifeLoss }
  | {
      readonly kind: 'hurt';
      readonly by: FighterID;
      readonly to: FighterID;
      readonly effect: string;
      readonly lost: LifeLoss;
    }
  | { readonly kind: 'died'; readonly who: FighterID; readonly by: FighterID }
);

export interface LifeLoss {
  readonly lostMilli: number;
  readonly leftMilli: number;
}

export type FighterID = string;

export interface Skill {
  readonly id: string;

  // each use rolls its damage between the two, both included
  readonly leastMilli: number;
  readonly mostMilli: number;
  readonly attackMs: number;
}

export interface Hit {
  readonly id: number;
  readonly by: FighterID;
  readonly to: FighterID;
  readonly skill: string;
  readonly damageMilli: number;
}

export interface EffectDefinition<ID extends string, State extends Json> {
  id: ID;
  stats: readonly [NameIn<ID>, ...Array<NameIn<ID>>];
  start: State;
  react: (state: State, event: FightEvent, view: FightView) => Answer<State> | null;
}

export type FightEvent =
  | { readonly kind: 'died'; readonly who: FighterID; readonly by: FighterID }
  | { readonly kind: 'hit-finished'; readonly hit: Hit; readonly lostMilli: number }
  | { readonly kind: 'skill-used'; readonly by: FighterID; readonly skill: string }
  | { readonly kind: 'enemies-arrived'; readonly group: number }
  | { readonly kind: 'woke' };

export interface Answer<State> {
  readonly state: State;
  readonly moves?: ReadonlyArray<FightMove>;
  readonly wakeAfterUs?: number;
  readonly figures?: ReadonlyArray<Figure>;
}

export interface FightMove {
  readonly kind: 'hurt';
  readonly to: FighterID;
  readonly by: FighterID;
  readonly amountMilli: number;
}

export interface FightView {
  readonly self: FighterID;
  readonly readStat: (who: FighterID, stat: StatName) => number;
  readonly roll: (name: string) => number;
}

export interface ExampleFight {
  readonly name: string;
  readonly input: StageInput;
}
