import type { EncounterDefinition, EnemySetup } from '@vers/fight';
import { buildEncounterStream, pickWeighted } from '@vers/rolls';
import type { ContentDocument, EncounterPool } from '../types';
import { buildEnemy } from './build-enemy';

export function buildEncounter(
  content: ContentDocument,
  pool: EncounterPool,
  difficulty: number,
  seed: string,
): EncounterDefinition {
  const archetypes = content.encounter.archetypes;
  const tuning = content.encounter.tuning;
  const rolls = buildEncounterStream(seed);
  const multiplier = difficulty * tuning.difficultyScalingFactor;

  const choices = pool.entries.map((entry) => {
    const enemy = archetypes.find((candidate) => candidate.id === entry.archetypeID);

    if (!enemy) {
      throw new TypeError('Unknown enemy');
    }

    return { value: enemy, weight: entry.weight };
  });

  const count = rolls.rollRange(tuning.waveCountMin, tuning.waveCountMax);

  const waves = Array.from({ length: count }, () => {
    const size = rolls.rollRange(tuning.waveSizeMin, tuning.waveSizeMax);

    return Array.from({ length: size }, (): EnemySetup =>
      buildEnemy(pickWeighted(rolls, choices), multiplier),
    );
  });

  return { waves };
}
