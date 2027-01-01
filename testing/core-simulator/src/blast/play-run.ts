import type { Step } from '../steps/step-schema';
import type { BlastFailure, BlastRun } from './types';

interface WorldOptions {
  readonly seed: number;
}

interface PlayedWorld {
  readonly run: (step: Step) => Promise<unknown>;
  readonly duringPlay: ReadonlyArray<{ step: number; rules: ReadonlyArray<string> }>;
  readonly rest: () => Promise<ReadonlyArray<string>>;
  readonly effects: () => Readonly<Record<string, number>>;
  readonly stop: () => Promise<void>;
}

export async function playRun(
  seed: number,
  steps: ReadonlyArray<Step>,
  createWorld: (options: WorldOptions) => Promise<PlayedWorld>,
): Promise<BlastRun> {
  let world: PlayedWorld;

  try {
    world = await createWorld({ seed });
  } catch (error) {
    return { seed, effects: {}, failure: buildCrash([], error) };
  }

  const failure = await playSteps(world, steps);

  const effects = world.effects();

  try {
    await world.stop();
  } catch (error) {
    // a world that broke may fail to stop as well, and its first failure says more
    return { seed, effects, failure: failure ?? buildCrash(steps, error) };
  }

  return { seed, effects, failure };
}

function buildCrash(steps: ReadonlyArray<Step>, error: unknown): BlastFailure {
  const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);

  return { broke: 'crash', when: 'crash', steps, detail };
}

// Stops at the first broken rule: later steps say nothing more about it.
async function playSteps(
  world: PlayedWorld,
  steps: ReadonlyArray<Step>,
): Promise<BlastFailure | null> {
  let played = 0;

  try {
    for (const step of steps) {
      played++;

      const answer = await world.run(step);

      const [found] = world.duringPlay;
      const broke = found?.rules[0];

      if (broke !== undefined) {
        const detail = JSON.stringify(answer ?? null);

        return { broke, when: 'during-play', steps: steps.slice(0, played), detail };
      }
    }

    const [broke] = await world.rest();

    return broke === undefined ? null : { broke, when: 'at-rest', steps, detail: '' };
  } catch (error) {
    return buildCrash(steps.slice(0, played), error);
  }
}
