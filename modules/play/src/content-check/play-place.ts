import { hashCanonical } from '@vers/canonical-json';
import type { StageOutcome } from '@vers/fight';
import type { ContentDocument, Rules } from '@vers/rules';
import { createEntryRunner } from './create-entry-runner';
import type { Place } from './types';

const FIGHTS = 200;

type PlacePlay =
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'no-place' }
  | { readonly kind: 'played' };

// Plays a place's fights as a device does, each through the entry that starts it and the one that
// ends it.
export function playPlace(
  rules: Rules,
  content: ContentDocument,
  place: Place,
  fights = FIGHTS,
): PlacePlay {
  const activity = place.activity;
  const stage = place.stage;
  const poolIndex = content.encounter.pools.findIndex((entry) => entry.id === place.pool);
  const policy = content.activities.find((entry) => entry.id === activity);

  if (poolIndex === -1 || !policy?.stages[stage - 1]) {
    return { kind: 'no-place' };
  }

  const run = { activity, stage, poolIndex, difficulty: place.difficulty };
  let playing = 'A fight';

  try {
    // no fight below may roll the rare enemy that can't be played
    for (const alone of collectLoneEnemies(content, poolIndex)) {
      playing = `A fight against only ${alone.enemy}`;

      const runAlone = createEntryRunner(rules, alone.content, { ...run, poolIndex: 0 });
      const played = runAlone(buildSeed(0));

      if (played.kind === 'refused') {
        return { kind: 'failed', reason: `${playing} is refused: ${played.reason}` };
      }
    }

    playing = 'Fight 0';

    const runEntries = createEntryRunner(rules, content, run);

    for (let index = 0; index < fights; index++) {
      playing = `Fight ${index}`;

      const played = runEntries(buildSeed(index));

      if (played.kind === 'refused') {
        return { kind: 'failed', reason: `The rules refuse fight ${index}: ${played.reason}` };
      }

      const limit = pickLimit(played.cause);

      if (limit !== null) {
        return { kind: 'failed', reason: `Fight ${index} reaches the ${limit} a fight may have` };
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return { kind: 'failed', reason: `${playing} crashes: ${message}` };
  }

  return { kind: 'played' };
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

function buildSeed(index: number) {
  return hashCanonical('content-check', index).slice(0, 32);
}

function pickLimit(cause: StageOutcome['cause']) {
  if (cause === 'time-limit') {
    return 'longest time';
  }

  return cause === 'event-limit' ? 'most events' : null;
}
