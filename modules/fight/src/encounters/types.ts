import type { Json } from '@vers/canonical-json';
import type { EncounterView, EnemySetup } from '../types';

export interface EncounterKind<Definition, State extends Json> {
  readonly start: (definition: Definition, maximumMs: number) => State;
  readonly collectEnemies: (definition: Definition) => ReadonlyArray<EnemySetup>;
  readonly pickNext: (
    definition: Definition,
    state: State,
    now: EncounterClock,
  ) => EncounterAnswer<State>;
  readonly view: (definition: Definition, state: State, atMs: number) => EncounterView;
}

export interface EncounterClock {
  readonly atUs: number;
  readonly enemiesLiving: number;
}

export interface EncounterAnswer<State> {
  readonly state: State;
  readonly arrivals: ReadonlyArray<EnemySetup>;
  readonly askAgainAtUs: number | null;
  readonly isOver: boolean;
}
