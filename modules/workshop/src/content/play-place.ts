import type { ContentDocument, Rules } from '@vers/rules';
import { buildFightSeed } from '../fights/build-fight-seed';
import { toSample } from '../fights/to-sample';
import type { End, Place, Sample } from '../types';
import { createEntryRunner } from './create-entry-runner';

const FIGHTS = 200;

// the seed that the fight commands use by default, so fight 7 of a place is fight 7 of `fight play`
const SEED = '1';

export type PlacePlay =
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'no-place' }
  | { readonly kind: 'played'; readonly samples: ReadonlyArray<Sample> };

interface PlayOptions {
  // How many of the fights also go through their entries, which take most of the time.
  readonly entryFights?: number;
}

export function playPlace(
  rules: Rules,
  content: ContentDocument,
  place: Place,
  options: PlayOptions = {},
): PlacePlay {
  const entryFights = options.entryFights ?? FIGHTS;
  const activity = place.activity;
  const difficulty = place.difficulty;
  const poolIndex = content.encounter.pools.findIndex((entry) => entry.id === place.pool);

  if (poolIndex === -1 || !content.activities.some((entry) => entry.id === activity)) {
    return { kind: 'no-place' };
  }

  const run = { activity, poolIndex, difficulty };
  const samples: Array<Sample> = [];
  let playing = 'A fight';

  try {
    // no fight below may roll the rare enemy that can't be played
    for (const alone of collectLoneEnemies(content, poolIndex)) {
      playing = `A fight against only ${alone.enemy}`;

      const runAlone = createEntryRunner(rules, alone.content, { ...run, poolIndex: 0 });
      const entries = runAlone(buildFightSeed(SEED, 0));

      if (entries.kind === 'refused') {
        return { kind: 'failed', reason: `${playing} is refused: ${entries.reason}` };
      }
    }

    const runEntries = createEntryRunner(rules, content, run);

    for (let index = 0; index < FIGHTS; index++) {
      playing = `Fight ${index}`;

      const input = buildSampleInput(content, place, index);
      const result = rules.buildFightSample(input);

      if (result.kind === 'refused') {
        return { kind: 'failed', reason: `The rules refuse fight ${index}: ${result.reason}` };
      }

      // a device's fight takes its own luck from the same seed, so it can end another way
      const entries = index < entryFights ? runEntries(input.fightSeed) : null;

      if (entries?.kind === 'refused') {
        return { kind: 'failed', reason: `The rules refuse fight ${index}: ${entries.reason}` };
      }

      const sample = toSample(result);
      const limit = pickLimit(sample.end) ?? pickLimit(entries?.cause ?? null);

      if (limit !== null) {
        return { kind: 'failed', reason: `Fight ${index} reaches the ${limit} a fight may have` };
      }

      samples.push(sample);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return { kind: 'failed', reason: `${playing} crashes: ${message}` };
  }

  return { kind: 'played', samples };
}

// The content with one pool that holds one enemy, for each enemy of the place's own pool.
function collectLoneEnemies(content: ContentDocument, poolIndex: number) {
  const encounter = content.encounter;
  const pool = encounter.pools[poolIndex];

  // every fight of a pool with one enemy is already against only that enemy
  if (!pool || pool.entries.length === 1) {
    return [];
  }

  return pool.entries.map((entry) => {
    const pools = [{ id: pool.id, entries: [entry] as const }] as const;

    return {
      enemy: entry.archetypeID,
      content: { ...content, encounter: { ...encounter, pools } },
    };
  });
}

function buildSampleInput(content: ContentDocument, place: Place, index: number) {
  return {
    content,
    activity: place.activity,
    pool: place.pool,
    difficulty: place.difficulty === 1 ? (1 as const) : (100 as const),
    fightSeed: buildFightSeed(SEED, index),
  };
}

function pickLimit(end: End | null) {
  if (end === 'time-limit') {
    return 'longest time';
  }

  return end === 'event-limit' ? 'most events' : null;
}
