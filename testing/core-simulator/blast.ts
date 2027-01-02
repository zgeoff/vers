import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { replay } from './create-world.ts';
import { STEP_WEIGHTS } from './src/blast/constants.ts';
import { createPlayer } from './src/blast/create-player.ts';
import { parseBlastInput } from './src/blast/parse-blast-input.ts';
import { pickSteps } from './src/blast/pick-steps.ts';
import { pickWorldKind } from './src/blast/pick-world-kind.ts';
import { readDrawn } from './src/blast/read-drawn.ts';
import { runBlast } from './src/blast/run-blast.ts';
import type { BlastFailure, BlastInput } from './src/blast/types.ts';
import { writeSaved } from './src/write-saved.ts';
import { writeSteps } from './src/write-steps.ts';

const worker = join(import.meta.dir, 'blast-worker.ts');

// how long one failure's steps are shortened for
const SHORTEN_MS = 120_000;

export async function blast(input: BlastInput, folder: string, hasProcesses = false) {
  await mkdir(folder, { recursive: true });

  const drawn = await readDrawn();

  const players = Array.from({ length: Math.min(8, availableParallelism()) }, () =>
    createPlayer(worker, {
      args: hasProcesses ? ['--processes'] : [],
      collectSteps: (seed) => pickSteps(seed, drawn, pickWorldKind(seed, hasProcesses)),
    }),
  );

  return runBlast(input, {
    players,
    pickWorld: (seed) => pickWorldKind(seed, hasProcesses),
    kinds: Object.keys(STEP_WEIGHTS),
    now: () => performance.now(),
    writeTest: (seed, failure) => writeTest(seed, failure, hasProcesses),
    async writeFailure(seed, failure) {
      const file = { kind: pickWorldKind(seed, hasProcesses), seed, hasProcesses, ...failure };

      // shortening can outlast the job's limit, so the log holds each failure at once
      console.error(`Seed ${seed} broke ${failure.broke} ${failure.when}\n${JSON.stringify(file)}`);

      await writeFile(join(folder, `${seed}.json`), `${JSON.stringify(file, null, 2)}\n`);
    },
  });
}

async function writeTest(seed: number, failure: BlastFailure, hasProcesses: boolean) {
  const run = { kind: pickWorldKind(seed, hasProcesses), seed, hasProcesses };
  const stopsAtMs = performance.now() + SHORTEN_MS;

  try {
    const saved = await writeSteps(
      { kind: run.kind, seed, steps: failure.steps },
      (steps) => replayFailure({ ...run, steps }),
      (file, slow) => writeSaved(import.meta.dir, `blast-${seed}`, { ...file, hasProcesses }, slow),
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
async function replayFailure(run: Parameters<typeof replay>[0]) {
  const startedAtMs = performance.now();

  try {
    return await replay(run);
  } catch {
    return { rules: ['crash'], elapsedMs: performance.now() - startedAtMs };
  }
}

if (import.meta.main) {
  const args = parseArgs({
    options: {
      runs: { type: 'string' },
      minutes: { type: 'string' },
      seed: { type: 'string' },
      processes: { type: 'boolean', default: false },
    },
  });

  const { processes, ...limits } = args.values;
  const numbers = z.record(z.string(), z.coerce.number()).parse(limits);
  const folder = process.env['VERS_BLAST_FOLDER'] ?? join(tmpdir(), 'vers-blast');

  const files = await mkdtemp(join(tmpdir(), 'vers-blast-files-'));

  // a run that never ends is killed with its worlds still open, so they all live in here
  process.env['TMPDIR'] = files;

  try {
    const result = await blast(parseBlastInput(numbers), folder, processes);

    console.log(JSON.stringify(result));

    process.exitCode = result.failed > 0 ? 1 : 0;
  } finally {
    await rm(files, { recursive: true, force: true });
  }
}
