import type { StageInput } from '@vers/fight';
import { buildFightSeed } from '@vers/rolls';
import type { OpenStageBody, Sources, StagePlace } from '../types';
import { buildEncounter } from './build-encounter';
import { getNodeDifficulty } from './get-node-difficulty';

export function buildStageInput(
  sources: Sources,
  place: StagePlace,
  body: OpenStageBody,
): StageInput {
  const content = sources.content;
  const activity = content.activities.find((candidate) => candidate.id === body.run.activityID);
  const node = sources.facts.read({ kind: 'revealed-node', id: place.nodeID });

  if (!activity || node?.kind !== 'revealed-node') {
    throw new TypeError('Missing stage inputs');
  }

  const pools = content.encounter.pools;
  const pool = pools[node.contentsRoll % pools.length];

  if (!pool) {
    throw new TypeError('Missing encounter pool');
  }

  const seed = buildFightSeed(node.seed, place);

  return {
    avatars: [{ build: body.build, condition: body.condition }],
    encounter: buildEncounter({
      content,
      activity,
      pool,
      difficulty: getNodeDifficulty(place.nodeID),
      seed,
    }),
    seed,
    maximumMs: activity.maximumMs,
  };
}
