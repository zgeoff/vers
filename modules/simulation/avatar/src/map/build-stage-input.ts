import type { EnemySetup, StageInput } from '@vers/fight';
import { buildEncounterStream, buildFightSeed } from '@vers/rolls';
import type { OpenStageBody, Sources, StagePlace } from '../types';
import { buildEnemy } from './build-enemy';
import { getDifficulty } from './get-difficulty';

export function buildStageInput(
  sources: Sources,
  place: StagePlace,
  body: OpenStageBody,
): StageInput {
  const content = sources.content;
  const activity = content.activities.find((candidate) => candidate.id === body.run.activityID);
  const node = sources.facts.read({ kind: 'revealed-node', id: place.nodeID });

  if (!activity || !node) {
    throw new TypeError('Missing stage inputs');
  }

  const pools = content.encounter.pools;
  const archetypes = content.encounter.archetypes;
  const tuning = content.encounter.tuning;
  const pool = pools[node.contentsRoll % pools.length];

  if (!pool) {
    throw new TypeError('Missing encounter pool');
  }

  const seed = buildFightSeed(node.seed, place);
  const rolls = buildEncounterStream(seed);
  const multiplier = getDifficulty(place.nodeID) * tuning.difficultyScalingFactor;
  let total = 0;

  const choices = pool.entries.map((entry) => {
    const enemy = archetypes.find((candidate) => candidate.id === entry.archetypeID);

    if (!enemy) {
      throw new TypeError('Unknown enemy');
    }

    total += entry.weight;

    return { enemy, limit: total };
  });

  const count = rolls.rollRange(tuning.waveCountMin, tuning.waveCountMax);

  const waves = Array.from({ length: count }, () => {
    const size = rolls.rollRange(tuning.waveSizeMin, tuning.waveSizeMax);

    return Array.from({ length: size }, (): EnemySetup => {
      const draw = rolls.rollRange(0, total - 1);
      const choice = choices.find((candidate) => draw < candidate.limit);

      if (!choice) {
        throw new RangeError('Invalid weight');
      }

      return buildEnemy(choice.enemy, multiplier);
    });
  });

  return {
    avatars: [{ build: body.build, condition: body.condition }],
    encounter: { waves },
    seed,
    maximumMs: activity.maximumMs,
  };
}
