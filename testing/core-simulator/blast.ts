import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { replay } from './create-world.ts';
import { createPlayer } from './src/blast/create-player.ts';
import { parseBlastInput } from './src/blast/parse-blast-input.ts';
import { stepKinds } from './src/blast/pick-steps.ts';
import { runBlast } from './src/blast/run-blast.ts';
import type { BlastFailure, BlastInput } from './src/blast/types.ts';
import { writeSaved } from './src/write-saved.ts';
import { writeSteps } from './src/write-steps.ts';

const worker = join(import.meta.dir, 'blast-worker.ts');

export async function blast(input: BlastInput, folder: string) {
  await mkdir(folder, { recursive: true });

  const players = Array.from({ length: Math.min(8, availableParallelism()) }, () =>
    createPlayer(worker),
  );

  return runBlast(input, {
    players,
    kinds: stepKinds,
    now: () => performance.now(),
    writeTest,
    async writeFailure(seed, failure) {
      const file = { kind: 'online', seed, ...failure };

      // shortening can outlast the job's limit, so the log names each failure at once
      console.error(`Seed ${seed} broke ${failure.broke} ${failure.when}`);

      await writeFile(join(folder, `${seed}.json`), `${JSON.stringify(file, null, 2)}\n`);
    },
  });
}

async function writeTest(seed: number, failure: BlastFailure) {
  const run = { kind: 'online', seed } as const;
  const when = failure.when === 'during-play' ? 'during-play' : 'at-rest';

  try {
    const saved = await writeSteps(
      { ...run, steps: failure.steps },
      (steps) => replay({ ...run, steps }),
      (file, slow) => writeSaved(import.meta.dir, `blast-${seed}`, file, slow),
      when,
    );

    return saved.file ?? null;
  } catch (error) {
    console.error(`Seed ${seed} was not saved`, error);

    return null;
  }
}

if (import.meta.main) {
  const args = parseArgs({
    options: { runs: { type: 'string' }, minutes: { type: 'string' }, seed: { type: 'string' } },
  });

  const numbers = z.record(z.string(), z.coerce.number()).parse(args.values);

  const folder = await mkdtemp(join(tmpdir(), 'vers-blast-'));
  const result = await blast(parseBlastInput(numbers), folder);

  console.log(JSON.stringify(result));

  if (result.failed > 0) {
    for await (const path of new Bun.Glob('*.json').scan({ cwd: folder, absolute: true })) {
      const text = await Bun.file(path).text();

      console.log(text);
    }

    process.exitCode = 1;
  }
}
