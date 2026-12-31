import type { Json } from '@vers/canonical-json';
import { match } from 'ts-pattern';
import type { EncounterDefinition, EncounterView, EnemySetup } from '../types';
import { createArrivals } from './arrivals/index';
import type { EncounterAnswer, EncounterClock, EncounterKind } from './types';
import { createWaves } from './waves/index';

interface EncounterStep extends Omit<EncounterAnswer<Json>, 'state'> {
  readonly applyState: () => void;
}

interface Encounter {
  readonly enemies: ReadonlyArray<EnemySetup>;
  readonly pickNext: (now: EncounterClock) => EncounterStep;
  readonly view: (atMs: number) => EncounterView;
}

export function createEncounter(encounter: EncounterDefinition, maximumMs: number): Encounter {
  return match(encounter)
    .with({ kind: 'arrivals' }, (definition) =>
      openEncounter(createArrivals(), definition, maximumMs),
    )
    .with({ kind: 'waves' }, (definition) => openEncounter(createWaves(), definition, maximumMs))
    .exhaustive();
}

function openEncounter<Definition, State extends Json>(
  kind: EncounterKind<Definition, State>,
  definition: Definition,
  maximumMs: number,
): Encounter {
  let state = kind.start(definition, maximumMs);

  return {
    enemies: kind.collectEnemies(definition),
    pickNext(now) {
      const { state: next, ...answer } = kind.pickNext(definition, state, now);

      return {
        ...answer,
        applyState: () => {
          state = next;
        },
      };
    },
    view: (atMs) => kind.view(definition, state, atMs),
  };
}
