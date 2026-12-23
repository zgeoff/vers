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
  })
  .parse(process.env);

const seeds = Array.from({ length: args.CHAOS_COUNT }, (_, index) => args.CHAOS_FROM + index);

test.each(seeds)('it keeps every rule under seed %d', async (seed) => {
  const databaseURL = await createDatabaseFromTemplate();
  const server = await createSimulatedServer(databaseURL);

  onTestFinished(() => server.stop());

  const failure = await runChaosSeed({
    createWorld: () => createCurrentCodeWorld(server, seed),
    seed,
    steps: buildChaosSteps(seed),
    timeBudgetMs: 2500,
  });

  expect(failure).toBeUndefined();
});
