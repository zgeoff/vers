import type { PlayWorld, Step } from '../types';
import { formatStep } from './format-step';
import { runShrink } from './run-shrink';
import { runSteps } from './run-steps';

interface RunChaosSeedOptions {
  readonly createWorld: () => Promise<PlayWorld>;
  readonly seed: number;

  readonly steps: ReadonlyArray<Step>;

  // the real time from the start of the seed after which the shortest steps so far are reported
  readonly timeBudgetMs: number;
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

  const deadlineMs = Date.now() + options.timeBudgetMs;

  let violations = await runInNewWorld(options.steps);

  if (violations.length === 0) {
    return undefined;
  }

  const steps = await runShrink(options.steps, async (candidate) => {
    if (Date.now() > deadlineMs) {
      return false;
    }

    const found = await runInNewWorld(candidate);

    if (found.length > 0) {
      violations = found;
    }

    return found.length > 0;
  });

  return [
    `seed ${options.seed} broke a rule:`,
    ...violations.map((violation) => `  - ${violation}`),
    `${steps.length} of its ${options.steps.length} steps are enough:`,
    ...steps.map((step, index) => `  ${index + 1}. ${formatStep(step)}`),
    `steps: ${JSON.stringify(steps)}`,
    `replay: CHAOS_FROM=${options.seed} CHAOS_COUNT=1 bun run chaos`,
  ].join('\n');
}
