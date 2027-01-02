import type { WorldKind } from '../types';
import type { BlastFailure, BlastInput, BlastRun } from './types';

interface Player {
  readonly play: (seed: number) => Promise<BlastRun>;
  readonly stop: () => void;
}

interface Parts {
  readonly players: ReadonlyArray<Player>;
  readonly kinds: ReadonlyArray<string>;
  readonly pickWorld: (seed: number) => WorldKind;
  readonly now: () => number;

  // keeps what broke before anything replays it
  readonly writeFailure: (seed: number, failure: BlastFailure) => Promise<void>;

  // shortens the steps and saves them as a test, or gives null when they don't break again
  readonly writeTest: (seed: number, failure: BlastFailure) => Promise<string | null>;
}

// Shortening plays a failure many times over, so a blast that breaks everywhere shortens only a few.
const MOST_SAVED = 3;

// one that won't repeat costs a single replay, so more of those are tried
const MOST_REPLAYED = 10;

export async function runBlast(input: BlastInput, parts: Parts) {
  const limit = input.limit;
  const startedAtMs = parts.now();

  const effects = new Set<string>();

  const failures: Array<{ seed: number; failure: BlastFailure }> = [];
  const worlds = { online: 0, offline: 0 };
  let runs = 0;

  const hasRoom = () =>
    'runs' in limit ? runs < limit.runs : parts.now() - startedAtMs < limit.minutes * 60_000;

  const playAll = async (player: Player) => {
    while (hasRoom()) {
      const seed = input.seed + runs;

      runs++;
      worlds[parts.pickWorld(seed)]++;

      const run = await player.play(seed);

      for (const [kind, count] of Object.entries(run.effects)) {
        if (count > 0) {
          effects.add(kind);
        }
      }

      if (run.failure) {
        failures.push({ seed, failure: run.failure });

        await parts.writeFailure(seed, run.failure);
      }
    }
  };

  try {
    await Promise.all(parts.players.map(playAll));
  } finally {
    for (const player of parts.players) {
      player.stop();
    }
  }

  const saved: Array<string> = [];

  for (const row of failures.slice(0, MOST_REPLAYED)) {
    if (saved.length === MOST_SAVED) {
      break;
    }

    const file = await parts.writeTest(row.seed, row.failure);

    if (file !== null) {
      saved.push(file);
    }
  }

  return {
    runs,
    failed: failures.length,
    never: parts.kinds.filter((kind) => !effects.has(kind)),
    saved,
    seed: input.seed,
    ...worlds,
  };
}
