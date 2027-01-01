import type { Json } from '@vers/canonical-json';
import type { z } from 'zod/mini';
import type { EnemySetup } from '../types';

// all that the engine knows of an encounter before it asks the kind
export interface OfKind {
  readonly kind: string;
}

// what a start saves for a fight of any kind: the enemies that arrive together, in order
export interface Saved extends OfKind {
  readonly groups: ReadonlyArray<ReadonlyArray<EnemySetup>>;
}

export type GroupsSchema = z.ZodMiniType<Saved['groups']>;

// One kind of fight. The list beside this file names each one.
export interface EncounterKind<
  Policy extends OfKind,
  Definition extends Saved,
  State extends Json,
> {
  readonly kind: Policy['kind'] & Definition['kind'];

  // what an activity in the content says of a fight of this kind. A fight builds no schemas, so
  // each kind builds its own only when asked
  readonly buildPolicy: () => z.ZodMiniType<Policy>;

  // what a start saves for the fight: its groups of enemies, and the kind's own fields
  readonly buildSchema: (groups: GroupsSchema) => z.ZodMiniType<Definition>;
  readonly measure: (policy: Policy) => EncounterSize;
  readonly roll: (policy: Policy, rolls: EncounterRolls) => Definition;
  readonly start: (definition: Definition, maximumMs: number) => State;
  readonly pickNext: (
    definition: Definition,
    state: State,
    now: EncounterClock,
  ) => EncounterAnswer<State>;

  // what the player reads above the fight, such as "1 of 4 waves cleared"
  readonly formatProgress: (definition: Definition, state: State, now: EncounterClock) => string;

  // what the player reads once the fight is won, with no full stop, such as "Every wave is down"
  readonly formatWin: (definition: Definition) => string;
}

// the largest fight that a policy can give, so the content check can refuse one that is too large
export interface EncounterSize {
  readonly mostGroups: number;
  readonly mostEnemies: number;

  // null when only the activity's longest time ends it
  readonly lastsMs: number | null;
}

export interface EncounterRolls {
  readonly rollRange: (least: number, most: number) => number;
  readonly rollEnemies: (count: number) => ReadonlyArray<EnemySetup>;
}

interface EncounterClock {
  readonly atUs: number;
  readonly enemiesLiving: number;
}

interface EncounterAnswer<State> {
  readonly state: State;
  readonly arrivals: ReadonlyArray<EnemySetup>;
  readonly askAgainAtUs: number | null;
  readonly isOver: boolean;
}

interface EncounterStep extends Omit<EncounterAnswer<Json>, 'state'> {
  readonly applyState: () => void;
}

// one fight's encounter, with its state inside
export interface Encounter {
  readonly pickNext: (now: EncounterClock) => EncounterStep;
  readonly formatProgress: (now: EncounterClock) => string;
  readonly formatWin: () => string;
}
