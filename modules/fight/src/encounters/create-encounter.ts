import invariant from 'tiny-invariant';
import type { EncounterDefinition } from '../types';
import { getEncounterKind } from './get-encounter-kind';
import type { Encounter } from './types';

export function createEncounter(definition: EncounterDefinition, maximumMs: number): Encounter {
  const groups = definition.groups;

  invariant(groups.length > 0 && groups.length <= 999, 'Expected 1 to 999 groups of enemies');

  invariant(
    groups.every((group) => group.length > 0),
    'Empty group of enemies',
  );

  return getEncounterKind(definition.kind).open(definition, maximumMs);
}
