import { availableParallelism } from 'node:os';
import { readRemovalOptions } from './read-removal-options';
import type { Fault } from './types';

type Run = (command: Array<string>, env?: Readonly<Record<string, string>>) => Promise<number>;

interface Step {
  readonly command: Array<string>;
  readonly env?: Readonly<Record<string, string>>;
}

const recording = 'modules/rules/chains/results.json';

// Runs every check and test that is left in a copy, then plays and pays one fight there. It stops at
// the first that fails.
export async function runCopyChecks(copy: string, run: Run): Promise<Array<Fault>> {
  const git = (...args: ReadonlyArray<string>) => {
    const result = Bun.spawnSync(['git', ...args], readRemovalOptions(copy));

    if (!result.success) {
      throw new Error(`git ${args[0]} failed in the copy: ${result.stderr.toString()}`);
    }

    return result.stdout.toString().trim();
  };

  // The fights of the recording change without an effect, so the copy records them anew against a
  // commit that has no recording to differ from.
  const tree = git('hash-object', '-w', '-t', 'tree', '/dev/null');
  const identity = ['-c', 'user.name=removal', '-c', 'user.email=removal@example.invalid'];
  const empty = git(...identity, 'commit-tree', tree, '-m', 'empty');
  const tasks = Math.min(4, availableParallelism());

  const steps: Array<Step> = [
    { command: ['run', 'rules:record'], env: { RULES_BASE: empty } },
    { command: ['scripts/src/bin/write-game-image.ts'] },
    { command: ['run', 'walls'] },
    { command: ['run', 'typecheck'] },
    { command: ['run', 'pg:test-container:start'] },
    { command: ['run', 'litestream:install'] },
    { command: ['run', 'test', `--concurrency=${tasks}`] },
    { command: ['run', '--cwd', 'testing/core-simulator', 'test:slow'] },
    { command: ['testing/foundation/src/bin/pay-fight.ts'] },
  ];

  for (const step of steps) {
    if ((await run(step.command, step.env)) !== 0) {
      const message = `Fix what fails after the removal: bun ${step.command.join(' ')}`;

      return [{ check: 8, message }];
    }

    // staged at once, so a later step that writes the recording again shows as a change
    if (step.command.includes('rules:record')) {
      git('add', '--force', recording);
    }
  }

  return [];
}
