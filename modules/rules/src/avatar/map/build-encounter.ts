import type { EncounterDefinition } from '@vers/fight';
import { buildEncounterStream, pickWeighted } from '@vers/rolls';
import { match } from 'ts-pattern';
import type { EncounterInput } from '../types';
import { buildEnemy } from './build-enemy';
import { countArrivals } from './count-arrivals';

export function buildEncounter(input: EncounterInput): EncounterDefinition {
  const archetypes = input.content.encounter.archetypes;
  const tuning = input.content.encounter.tuning;
  const rolls = buildEncounterStream(input.seed);
  const growthPercent = tuning.growthPercent;

  const choices = input.pool.entries.map((entry) => {
    const enemy = archetypes.find((candidate) => candidate.id === entry.archetypeID);

    if (!enemy) {
      throw new TypeError('Unknown enemy');
    }

    return { value: enemy, weight: entry.weight };
  });

  const rollEnemies = (length: number) =>
    Array.from({ length }, () =>
      buildEnemy(pickWeighted(rolls, choices), input.difficulty, growthPercent),
    );

  return match(input.activity.encounter)
    .with({ kind: 'waves' }, (policy) => {
      const count = rolls.rollRange(tuning.waveCountMin, tuning.waveCountMax);

      const waves = Array.from({ length: count }, () =>
        rollEnemies(rolls.rollRange(tuning.waveSizeMin, tuning.waveSizeMax)),
      );

      return { kind: policy.kind, waves };
    })
    .with({ kind: 'arrivals' }, (policy) => ({
      ...policy,
      enemies: rollEnemies(countArrivals(policy)),
    }))
    .exhaustive();
}
