interface Run<Step> {
  readonly kind: 'online';
  readonly seed: number;
  readonly steps: ReadonlyArray<Step>;
}

interface Replay {
  readonly rules: ReadonlyArray<string>;
  readonly duringPlay?: ReadonlyArray<{ readonly rules: ReadonlyArray<string> }> | undefined;
  readonly elapsedMs: number;
}

type When = 'at-rest' | 'during-play';

export async function writeSteps<Step>(
  run: Run<Step>,
  replay: (steps: ReadonlyArray<Step>) => Promise<Replay>,
  write: (file: Run<Step> & { broke: string }, slow: boolean) => Promise<string>,
  when: When = 'at-rest',
) {
  const first = await replay(run.steps);

  const [broke] = collectRules(first, when);

  if (broke === undefined) {
    return { broke: null };
  }

  const repeat = await replay(run.steps);

  if (!collectRules(repeat, when).includes(broke)) {
    throw new Error(`${broke} did not repeat on the original steps`);
  }

  let steps = [...run.steps];
  let index = 0;

  while (index < steps.length) {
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

  return (result.duringPlay ?? []).flatMap((found) => found.rules);
}
