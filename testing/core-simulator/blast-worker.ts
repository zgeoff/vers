import { createBackgroundWork } from '@zgeoff/std';
import { z } from 'zod';
import { createWorld } from './create-world.ts';
import { pickSteps } from './src/blast/pick-steps.ts';
import { playRun } from './src/blast/play-run.ts';
import { readDrawn } from './src/blast/read-drawn.ts';

const background = createBackgroundWork({
  onError: (error) => {
    console.error(error);
    process.exit(1);
  },
});

const reading = readDrawn();
const hasProcesses = process.argv.includes('--processes');

// Plays the run of each seed that the blast sends it, one after another.
process.on('message', (message) => {
  const seed = z.int().parse(message);

  background.run('play a run', () => playSeed(seed));
});

async function playSeed(seed: number) {
  const drawn = await reading;

  const run = await playRun(seed, pickSteps(seed, drawn), (options) =>
    createWorld({ ...options, hasProcesses }),
  );

  process.send?.(run);
}
