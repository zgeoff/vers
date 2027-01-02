import type { z } from 'zod';
import type { runSchema } from './create-world.ts';
import { createWorld } from './create-world.ts';

// a replay's own process takes about a second to start, a fifth of a test's 5 s on CI
export async function playRun(run: z.infer<typeof runSchema>) {
  const world = await createWorld(run);

  try {
    const answers = [];

    for (const step of run.steps) {
      const answer = await world.run(world.parse(step));

      answers.push(answer);
    }

    const rules = await world.rest();

    const trace =
      run.trace === true ? { answers, saves: world.saves(), state: await world.read() } : undefined;

    return {
      rules,
      duringPlay: world.duringPlay.length > 0 ? world.duringPlay : undefined,
      trace,
    };
  } finally {
    await world.stop();
  }
}
