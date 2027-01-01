import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { replay } from './create-world.ts';
import { STEP_WEIGHTS } from './src/blast/constants.ts';
import { createPlayer } from './src/blast/create-player.ts';
import { parseBlastInput } from './src/blast/parse-blast-input.ts';
import { pickSteps } from './src/blast/pick-steps.ts';
import { readDrawn } from './src/blast/read-drawn.ts';
import { runBlast } from './src/blast/run-blast.ts';
import type { BlastFailure, BlastInput } from './src/blast/types.ts';
import type { Step } from './src/steps/step-schema.ts';
import { writeSaved } from './src/write-saved.ts';
import { writeSteps } from './src/write-steps.ts';

const worker = join(import.meta.dir, 'blast-worker.ts');

// how long one failure's steps are shortened for
const SHORTEN_MS = 120_000;

export async function blast(input: BlastInput, folder: string) {
  await mkdir(folder, { recursive: true });

  const drawn = await readDrawn();

  const players = Array.from({ length: Math.min(8, availableParallelism()) }, () =>
    createPlayer(worker, { collectSteps: (seed) => pickSteps(seed, drawn) }),
  );

  return runBlast(input, {
    players,
    kinds: Object.keys(STEP_WEIGHTS),
    now: () => performance.now(),
    writeTest,
    async writeFailure(seed, failure) {
      const file = { kind: 'online', seed, ...failure };

      // shortening can outlast the job's limit, so the log holds each failure at once
      console.error(`Seed ${seed} broke ${failure.broke} ${failure.when}\n${JSON.stringify(file)}`);

      await writeFile(join(folder, `${seed}.json`), `${JSON.stringify(file, null, 2)}\n`);
    },
  });
}

async function writeTest(seed: number, failure: BlastFailure) {
  const run = { kind: 'online', seed } as const;
  const stopsAtMs = performance.now() + SHORTEN_MS;

  try {
    const saved = await writeSteps(
      { ...run, steps: failure.steps },
      (steps) => replayFailure(seed, steps),
      (file, slow) => writeSaved(import.meta.dir, `blast-${seed}`, file, slow),
      {
        when: failure.when === 'during-play' ? 'during-play' : 'at-rest',
        broke: failure.broke,
        hasTime: () => performance.now() < stopsAtMs,
      },
    );

    return saved.file ?? null;
  } catch (error) {
    console.error(`Seed ${seed} was not saved`, error);

    return null;
  }
}

// a replay that throws or never ends is a crash of the same kind as the run's own
async function replayFailure(seed: number, steps: ReadonlyArray<Step>) {
  const startedAtMs = performance.now();

  try {
    return await replay({ kind: 'online', seed, steps });
  } catch {
    return { rules: ['crash'], elapsedMs: performance.now() - startedAtMs };
  }
}

if (import.meta.main) {
  const args = parseArgs({
    options: { runs: { type: 'string' }, minutes: { type: 'string' }, seed: { type: 'string' } },
  });

  const numbers = z.record(z.string(), z.coerce.number()).parse(args.values);

  const spare = await mkdtemp(join(tmpdir(), 'vers-blast-'));

  const folder = process.env['VERS_BLAST_FOLDER'] ?? spare;

  const result = await blast(parseBlastInput(numbers), folder);

  console.log(JSON.stringify(result));

  process.exitCode = result.failed > 0 ? 1 : 0;
}
