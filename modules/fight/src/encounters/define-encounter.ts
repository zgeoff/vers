import type { Json } from '@vers/canonical-json';
import invariant from 'tiny-invariant';
import type { z } from 'zod/mini';
import type {
  Encounter,
  EncounterKind,
  EncounterRolls,
  EncounterSize,
  GroupsSchema,
  OfKind,
  Saved,
} from './types';

interface DefinedEncounter<Policy extends OfKind, Definition extends Saved> {
  readonly kind: Policy['kind'] & Definition['kind'];
  readonly buildPolicy: () => z.ZodMiniType<Policy>;
  readonly buildSchema: (groups: GroupsSchema) => z.ZodMiniType<Definition>;
  readonly measure: (policy: OfKind) => EncounterSize;
  readonly roll: (policy: OfKind, rolls: EncounterRolls) => Definition;
  readonly open: (definition: OfKind, maximumMs: number) => Encounter;
}

// A kind knows its own policy, saved fields and state. Everyone else holds it without them, and hands
// it back only what has its name.
export function defineEncounter<
  Policy extends OfKind,
  Definition extends Saved,
  State extends Json,
>(encounter: EncounterKind<Policy, Definition, State>): DefinedEncounter<Policy, Definition> {
  const kind = encounter.kind;
  const isPolicy = (value: OfKind): value is Policy => value.kind === kind;
  const isDefinition = (value: OfKind): value is Definition => value.kind === kind;

  return {
    kind,
    buildPolicy: encounter.buildPolicy,
    buildSchema: encounter.buildSchema,
    measure(policy) {
      invariant(isPolicy(policy), 'Expected a policy of this kind');

      return encounter.measure(policy);
    },
    roll(policy, rolls) {
      invariant(isPolicy(policy), 'Expected a policy of this kind');

      return encounter.roll(policy, rolls);
    },
    open(definition, maximumMs) {
      invariant(isDefinition(definition), 'Expected an encounter of this kind');

      let state = encounter.start(definition, maximumMs);

      return {
        pickNext(now) {
          const { state: next, ...answer } = encounter.pickNext(definition, state, now);

          return {
            ...answer,
            applyState: () => {
              state = next;
            },
          };
        },
        formatProgress: (now) => encounter.formatProgress(definition, state, now),
        formatWin: () => encounter.formatWin(definition),
      };
    },
  };
}
