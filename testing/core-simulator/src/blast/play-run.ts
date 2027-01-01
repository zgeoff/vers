import type { Step } from '../steps/step-schema';
import type { BlastRun } from './types';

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

// Stops at the first broken rule: later steps say nothing more about it.
export async function playRun(
  seed: number,
  steps: ReadonlyArray<Step>,
  createWorld: (options: WorldOptions) => Promise<PlayedWorld>,
): Promise<BlastRun> {
  let played = 0;
  let world: PlayedWorld | undefined;

  try {
    world = await createWorld({ seed });

    for (const step of steps) {
      played++;

      await world.run(step);

      const [found] = world.duringPlay;
      const broke = found?.rules[0];

      if (broke !== undefined) {
        const failure = { broke, when: 'during-play', steps: steps.slice(0, played) } as const;

        return { seed, effects: world.effects(), failure: { ...failure, detail: '' } };
      }
    }

    const [broke] = await world.rest();

    const failure = broke === undefined ? null : { broke, when: 'at-rest' as const, steps };

    return { seed, effects: world.effects(), failure: failure && { ...failure, detail: '' } };
  } catch (error) {
    const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);

    const failure = {
      broke: 'crash',
      when: 'crash',
      steps: steps.slice(0, played),
      detail,
    } as const;

    return { seed, effects: world?.effects() ?? {}, failure };
  } finally {
    // a world that crashed may fail to stop as well, and its process ends soon
    await world?.stop().catch(() => {});
  }
}
