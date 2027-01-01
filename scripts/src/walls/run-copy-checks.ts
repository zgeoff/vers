import { availableParallelism } from 'node:os';
import { readRemovalOptions } from './read-removal-options';

type Run = (command: Array<string>, env?: Readonly<Record<string, string>>) => Promise<number>;

const recording = 'modules/rules/chains/results.json';

// Runs every check and test that is left in a copy, then plays and pays one fight there.
export async function runCopyChecks(copy: string, run: Run) {
  const git = (...args: ReadonlyArray<string>) => {
    const result = Bun.spawnSync(['git', ...args], readRemovalOptions(copy));

    if (!result.success) {
      throw new Error(`git ${args[0]} failed in the copy: ${result.stderr.toString()}`);
    }

    return result.stdout.toString().trim();
  };

  const check = async (command: Array<string>, env?: Readonly<Record<string, string>>) => {
    if ((await run(command, env)) !== 0) {
      throw new Error(`check 8 — Fix failure after removal: bun ${command.join(' ')}`);
    }
  };

  // The fights of the recording change without an effect, so the copy records them anew against a
  // commit that has no recording to differ from.
  const tree = git('hash-object', '-w', '-t', 'tree', '/dev/null');
  const identity = ['-c', 'user.name=removal', '-c', 'user.email=removal@example.invalid'];
  const empty = git(...identity, 'commit-tree', tree, '-m', 'empty');

  await check(['run', 'rules:record'], { RULES_BASE: empty });

  git('add', '--force', recording);

  const tasks = Math.min(4, availableParallelism());

  for (const command of [
    ['scripts/src/bin/write-game-image.ts'],
    ['run', 'walls'],
    ['run', 'typecheck'],
    ['run', 'pg:test-container:start'],
    ['run', 'litestream:install'],
    ['run', 'test', `--concurrency=${tasks}`],
    ['testing/foundation/src/bin/pay-fight.ts'],
  ]) {
    await check(command);
  }
}
