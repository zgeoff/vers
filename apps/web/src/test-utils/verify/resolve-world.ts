import { pickWorldChoice } from './pick-world-choice';
import { pickWorldRefusal } from './pick-world-refusal';

// Takes `--world` out of the process's arguments and hands it to the run through the environment.
// Gives why `up` can't start that world, or null.
export async function resolveWorld(script: string) {
  const choice = pickWorldChoice(process.argv.slice(2));

  if (choice.kind !== 'chosen') {
    return choice.kind === 'none' ? null : choice.message;
  }

  const index = choice.args.indexOf('--target');
  const target = index === -1 ? [] : choice.args.slice(index, index + 2);

  const child = Bun.spawn([process.execPath, script, 'simulator', 'read-steps', ...target], {
    stdout: 'pipe',
    stderr: 'ignore',
  });

  const answer: unknown = await new Response(child.stdout).json();

  const refusal = pickWorldRefusal(
    { world: choice.world, isRestart: choice.args.includes('--restart') },
    answer,
  );

  if (refusal === null) {
    process.argv.splice(2, Infinity, ...choice.args);

    process.env['VERS_VERIFY_WORLD'] = choice.world;
  }

  return refusal;
}
