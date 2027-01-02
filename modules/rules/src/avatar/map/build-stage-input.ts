import type { StageInput } from '@vers/fight';
import { buildFightSeed } from '@vers/rolls';
import type { Sources, StagePlace, StageStart } from '../types';
import { buildEncounter } from './build-encounter';
import { getNodeDifficulty } from './get-node-difficulty';

export function buildStageInput(
  sources: Sources,
  place: StagePlace,
  start: StageStart,
): StageInput {
  const content = sources.content;
  const activity = content.activities.find((candidate) => candidate.id === start.activityID);
  const policy = activity?.stages[place.stageNumber];
  const node = sources.facts.read({ kind: 'revealed-node', id: place.nodeID });

  if (!activity || !policy || node?.kind !== 'revealed-node') {
    throw new TypeError('Missing stage inputs');
  }

  const pools = content.encounter.pools;
  const pool = pools[node.contentsRoll % pools.length];

  if (!pool) {
    throw new TypeError('Missing encounter pool');
  }

  const seed = buildFightSeed(node.seed, place);

  return {
    avatars: [{ build: start.build, condition: start.condition }],
    encounter: buildEncounter({
      content,
      policy,
      pool,
      difficulty: getNodeDifficulty(place.nodeID),
      seed,
    }),
    seed,
    maximumMs: activity.maximumMs,
  };
}
