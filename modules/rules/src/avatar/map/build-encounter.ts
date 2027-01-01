import { getEncounterKind } from '@vers/fight';
import type { EncounterDefinition } from '@vers/fight';
import { buildEncounterStream, pickWeighted } from '@vers/rolls';
import type { EncounterInput } from '../types';
import { buildEnemy } from './build-enemy';

export function buildEncounter(input: EncounterInput): EncounterDefinition {
  const archetypes = input.content.encounter.archetypes;
  const growthPercent = input.content.encounter.tuning.growthPercent;
  const rolls = buildEncounterStream(input.seed);
  const policy = input.activity.encounter;

  const choices = input.pool.entries.map((entry) => {
    const enemy = archetypes.find((candidate) => candidate.id === entry.archetypeID);

    if (!enemy) {
      throw new TypeError('Unknown enemy');
    }

    return { value: enemy, weight: entry.weight };
  });

  return getEncounterKind(policy.kind).roll(policy, {
    rollRange: rolls.rollRange,
    rollEnemies: (length) =>
      Array.from({ length }, () =>
        buildEnemy(pickWeighted(rolls, choices), input.difficulty, growthPercent),
      ),
  });
}
