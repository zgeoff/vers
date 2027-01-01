import { join } from 'node:path';
import { buildGoldContent } from '@vers/rules/fixtures';
import { createBackgroundWork } from '@zgeoff/std';
import { z } from 'zod';
import { createWorld } from './create-world.ts';
import { pickSteps } from './src/blast/pick-steps.ts';
import { playRun } from './src/blast/play-run.ts';
import { readExampleCalls } from './src/blast/read-example-calls.ts';

const background = createBackgroundWork({
  onError: (error) => {
    console.error(error);
    process.exit(1);
  },
});

const slots = buildGoldContent().gear.slots.map((slot) => slot.id);
const exampleCalls = readExampleCalls(join(import.meta.dir, '../../modules'));

// Plays the run of each seed that the blast sends it, one after another.
process.on('message', (message) => {
  const seed = z.int().parse(message);

  background.run('play a run', () => playSeed(seed));
});

async function playSeed(seed: number) {
  const calls = await exampleCalls;
  const run = await playRun(seed, pickSteps(seed, { calls, slots }), createWorld);

  process.send?.(run);
}
