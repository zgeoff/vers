import type { Place } from '@vers/play/content-check';
import type { ContentDocument, RulesFile } from '@vers/rules';
import { buildFightSeed } from '../fights/build-fight-seed';
import { createFighter } from '../fights/create-fighter';
import { toSample } from '../fights/to-sample';
import type { Sample } from '../types';

const FIGHTS = 200;

// the seed that the fight commands use by default, so fight 7 of a place is fight 7 of `fight play`
const SEED = '1';

type PlaceSamples =
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'played'; readonly samples: ReadonlyArray<Sample> };

// The fights that a place's figures come from, by an avatar halfway through the place's level.
export function playSamples(
  rules: RulesFile,
  content: ContentDocument,
  place: Place,
): PlaceSamples {
  const samples: Array<Sample> = [];
  const build = { level: place.difficulty, intoLevelPercent: 50, worn: [], lines: [] };
  let playing = 'A fight';

  try {
    const playFight = createFighter(rules, { content, ...place, build });

    for (let index = 0; index < FIGHTS; index++) {
      playing = `Fight ${index}`;

      const result = playFight(buildFightSeed(SEED, index));

      if (result.kind === 'refused') {
        return { kind: 'failed', reason: `The rules refuse fight ${index}: ${result.reason}` };
      }

      const sample = toSample(result);

      if (sample.end === 'time-limit') {
        return {
          kind: 'failed',
          reason: `Fight ${index} reaches the longest time a fight may have`,
        };
      }

      if (sample.end === 'event-limit') {
        return {
          kind: 'failed',
          reason: `Fight ${index} reaches the most events a fight may have`,
        };
      }

      samples.push(sample);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return { kind: 'failed', reason: `${playing} crashes: ${message}` };
  }

  return { kind: 'played', samples };
}
