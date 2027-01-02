import type { WorldKind } from './types';

interface Run<Step> {
  readonly kind: WorldKind;
  readonly seed: number;
  readonly steps: ReadonlyArray<Step>;
}

interface Replay {
  readonly rules: ReadonlyArray<string>;
  readonly duringPlay?: ReadonlyArray<{ readonly rules: ReadonlyArray<string> }> | undefined;
  readonly elapsedMs: number;
}

type When = 'at-rest' | 'during-play';

interface Options {
  readonly when?: When;

  // the rule that a run already broke. Without it, the first rule that the replay breaks
  readonly broke?: string;

  // false once the steps must be saved as short as they are
  readonly hasTime?: () => boolean;
}

export async function writeSteps<Step>(
  run: Run<Step>,
  replay: (steps: ReadonlyArray<Step>) => Promise<Replay>,
  write: (file: Run<Step> & { broke: string }, slow: boolean) => Promise<string>,
  options: Options = {},
) {
  const when = options.when ?? 'at-rest';
  const hasTime = options.hasTime ?? (() => true);

  const first = await replay(run.steps);

  const found = collectRules(first, when);

  const broke =
    options.broke === undefined ? found[0] : found.find((rule) => rule === options.broke);

  if (broke === undefined) {
    return { broke: null };
  }

  const repeat = await replay(run.steps);

  if (!collectRules(repeat, when).includes(broke)) {
    throw new Error(`${broke} did not repeat on the original steps`);
  }

  let steps = [...run.steps];
  let index = 0;

  while (index < steps.length && hasTime()) {
    const candidate = steps.toSpliced(index, 1);

    const result = await replay(candidate);

    if (collectRules(result, when).includes(broke)) {
      steps = candidate;
      index = 0;
    } else {
      index += 1;
    }
  }

  const final = await replay(steps);

  if (!collectRules(final, when).includes(broke)) {
    throw new Error(`${broke} did not repeat after shortening`);
  }

  const file = await write(
    { kind: run.kind, seed: run.seed, broke, steps },
    final.elapsedMs > 3000,
  );

  return { broke, steps: steps.length, file };
}

function collectRules(result: Replay, when: When) {
  if (when === 'at-rest') {
    return result.rules;
  }

  // a run stops at its first broken rule, so a later one would say that other steps broke it
  return result.duringPlay?.[0]?.rules.slice(0, 1) ?? [];
}
