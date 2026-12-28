interface Run<Step> {
  readonly kind: 'online';
  readonly seed: number;
  readonly steps: ReadonlyArray<Step>;
}

interface Replay {
  readonly rules: ReadonlyArray<string>;
  readonly elapsedMs: number;
}

export async function writeSteps<Step>(
  run: Run<Step>,
  replay: (steps: ReadonlyArray<Step>) => Promise<Replay>,
  write: (file: Run<Step> & { broke: string }, slow: boolean) => Promise<string>,
) {
  const first = await replay(run.steps);

  const [broke] = first.rules;

  if (broke === undefined) {
    return { broke: null };
  }

  const repeat = await replay(run.steps);

  if (!repeat.rules.includes(broke)) {
    throw new Error(`${broke} did not repeat on the original steps`);
  }

  let steps = [...run.steps];
  let index = 0;

  while (index < steps.length) {
    const candidate = steps.toSpliced(index, 1);

    const result = await replay(candidate);

    if (result.rules.includes(broke)) {
      steps = candidate;
      index = 0;
    } else {
      index += 1;
    }
  }

  const final = await replay(steps);

  if (!final.rules.includes(broke)) {
    throw new Error(`${broke} did not repeat after shortening`);
  }

  const file = await write(
    { kind: run.kind, seed: run.seed, broke, steps },
    final.elapsedMs > 3000,
  );

  return { broke, steps: steps.length, file };
}
