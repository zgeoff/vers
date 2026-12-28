import { createWorld, runSchema } from './create-world.ts';

const input: unknown = await Bun.stdin.json();

const run = runSchema.parse(input);

if (run.kind !== 'online' || !Number.isSafeInteger(run.seed)) {
  throw new Error('Expected an online run');
}

const world = await createWorld(run);

const answers = [];

try {
  for (const step of run.steps) {
    const answer = await world.run(world.parse(step));

    answers.push(answer);
  }

  const rules = await world.rest();

  const trace =
    run.trace === true ? { answers, saves: world.saves(), state: await world.read() } : undefined;

  console.log(
    JSON.stringify({
      rules,
      duringPlay: world.duringPlay.length > 0 ? world.duringPlay : undefined,
      trace,
    }),
  );
} finally {
  await world.stop();
}
