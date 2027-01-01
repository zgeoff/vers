import type { Place } from '@vers/play/content-check';
import type { ContentDocument, Rules } from '@vers/rules';
import { buildFightSeed } from '../fights/build-fight-seed';
import { toSample } from '../fights/to-sample';
import type { Sample } from '../types';

const FIGHTS = 200;

type PlaceSamples =
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'played'; readonly samples: ReadonlyArray<Sample> };

// The fights that a place's figures come from. They need no entry, so they are quick.
export function playSamples(rules: Rules, content: ContentDocument, place: Place): PlaceSamples {
  const samples: Array<Sample> = [];

  for (let index = 0; index < FIGHTS; index++) {
    const played = playSample(rules, content, place, index);

    if (typeof played === 'string') {
      return { kind: 'failed', reason: played };
    }

    samples.push(played);
  }

  return { kind: 'played', samples };
}

// the seed that the fight commands use by default, so fight 7 of a place is fight 7 of `fight play`
const SEED = '1';

// gives the reason in place of a fight that no figure can count
function playSample(rules: Rules, content: ContentDocument, place: Place, index: number) {
  try {
    const result = rules.buildFightSample({
      content,
      activity: place.activity,
      pool: place.pool,
      difficulty: place.difficulty === 1 ? 1 : 100,
      fightSeed: buildFightSeed(SEED, index),
    });

    if (result.kind === 'refused') {
      return `The rules refuse fight ${index}: ${result.reason}`;
    }

    const sample = toSample(result);

    if (sample.end === 'time-limit') {
      return `Fight ${index} reaches the longest time a fight may have`;
    }

    return sample.end === 'event-limit'
      ? `Fight ${index} reaches the most events a fight may have`
      : sample;
  } catch (error) {
    return `Fight ${index} crashes: ${error instanceof Error ? error.message : String(error)}`;
  }
}
