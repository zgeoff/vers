import type { PlayWorld, Step } from '../types';
import { formatStep } from './format-step';
import { runShrink } from './run-shrink';
import { runSteps } from './run-steps';

interface RunChaosSeedOptions {
  readonly createWorld: () => Promise<PlayWorld>;
  readonly isShrinking: boolean;
  readonly seed: number;
  readonly steps: ReadonlyArray<Step>;
}

// Answers nothing when every rule held, or the report of what broke.
export async function runChaosSeed(
  options: Readonly<RunChaosSeedOptions>,
): Promise<string | undefined> {
  const runInNewWorld = async (steps: ReadonlyArray<Step>): Promise<ReadonlyArray<string>> => {
    const world = await options.createWorld();

    try {
      return await runSteps(world, steps);
    } finally {
      await world.remove();
    }
  };

  const violations = await runInNewWorld(options.steps);

  if (violations.length === 0) {
    return undefined;
  }

  const steps = options.isShrinking
    ? await runShrink(options.steps, async (candidate) => {
        const found = await runInNewWorld(candidate);

        return found.length > 0;
      })
    : options.steps;

  const shortened = options.isShrinking ? await runInNewWorld(steps) : violations;

  return [
    `seed ${options.seed} broke a rule:`,
    ...shortened.map((violation) => `  - ${violation}`),
    `${steps.length} of its ${options.steps.length} steps are enough:`,
    ...steps.map((step, index) => `  ${index + 1}. ${formatStep(step)}`),
    `steps: ${JSON.stringify(steps)}`,
    `replay: CHAOS_FROM=${options.seed} CHAOS_COUNT=1 bun run chaos`,
  ].join('\n');
}
