import { expect, onTestFinished, test } from 'bun:test';
import { createDatabaseFromTemplate } from '@vers/service-test-utils/bun';
import { z } from 'zod';
import { buildChaosSteps } from './chaos/build-chaos-steps';
import { runChaosSeed } from './chaos/run-chaos-seed';
import { createCurrentCodeWorld } from './current-code/create-current-code-world';
import { createSimulatedServer } from './current-code/create-simulated-server';

const args = z
  .object({
    CHAOS_COUNT: z.coerce.number().int().min(1).default(20),
    CHAOS_FROM: z.coerce.number().int().min(1).default(1),
    CHAOS_SHRINK: z.stringbool().default(true),
  })
  .parse(process.env);

test('it keeps every rule for each seed in the range', async () => {
  const databaseURL = await createDatabaseFromTemplate();
  const server = await createSimulatedServer(databaseURL);

  onTestFinished(() => server.stop());

  const failures: Array<string> = [];

  for (let seed = args.CHAOS_FROM; seed < args.CHAOS_FROM + args.CHAOS_COUNT; seed += 1) {
    const failure = await runChaosSeed({
      createWorld: () => createCurrentCodeWorld(server, seed),
      isShrinking: args.CHAOS_SHRINK,
      seed,
      steps: buildChaosSteps(seed),
    });

    if (failure !== undefined) {
      failures.push(failure);
      process.stdout.write(`${failure}\n`);
    }
  }

  process.stdout.write(`${args.CHAOS_COUNT} seeds, ${failures.length} failed\n`);

  expect(failures).toStrictEqual([]);
});
