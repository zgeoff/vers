import type { ContentDocument, Rules } from '@vers/rules';
import { hasPlayableEnemies } from '@vers/rules/workshop';
import { buildFightSeed } from '../fights/build-fight-seed';
import { toSample } from '../fights/to-sample';
import type { Place, Sample } from '../types';
import { createEntryRunner } from './create-entry-runner';

const FIGHTS = 200;

// the seed that the fight commands use by default, so fight 7 of a place is fight 7 of `fight play`
const SEED = '1';

export type PlacePlay =
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'no-place' }
  | { readonly kind: 'played'; readonly samples: ReadonlyArray<Sample> };

interface PlayOptions {
  // They take most of the time, and content that is live has passed them.
  readonly withEntries: boolean;
}

export function playPlace(
  rules: Rules,
  content: ContentDocument,
  place: Place,
  options: PlayOptions,
): PlacePlay {
  const activity = place.activity;
  const pool = place.pool;
  const difficulty = place.difficulty;
  const poolIndex = content.encounter.pools.findIndex((entry) => entry.id === pool);

  if (poolIndex === -1 || !content.activities.some((entry) => entry.id === activity)) {
    return { kind: 'no-place' };
  }

  // no fight here may roll the rare enemy that can't be played
  if (!hasPlayableEnemies({ content, pool, difficulty })) {
    return { kind: 'failed', reason: 'An enemy has under one point of life at this difficulty' };
  }

  const samples: Array<Sample> = [];
  let index = 0;

  try {
    const runEntries = options.withEntries
      ? createEntryRunner(rules, content, { activity, poolIndex, difficulty })
      : () => null;

    for (; index < FIGHTS; index++) {
      const fightSeed = buildFightSeed(SEED, index);

      const result = rules.buildFightSample({
        content,
        activity,
        pool,
        difficulty: difficulty === 1 ? 1 : 100,
        fightSeed,
      });

      const refused = result.kind === 'refused' ? result.reason : runEntries(fightSeed);

      if (refused !== null || result.kind === 'refused') {
        return { kind: 'failed', reason: `The rules refuse fight ${index}: ${refused}` };
      }

      const sample = toSample(result);

      if (sample.end === 'time-limit' || sample.end === 'event-limit') {
        const limit = sample.end === 'time-limit' ? 'longest time' : 'most events';

        return { kind: 'failed', reason: `Fight ${index} reaches the ${limit} a fight may have` };
      }

      samples.push(sample);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return { kind: 'failed', reason: `Fight ${index} crashes: ${message}` };
  }

  return { kind: 'played', samples };
}
