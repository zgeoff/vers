import { availableParallelism } from 'node:os';
import { readRemovalOptions } from './read-removal-options';
import type { Fault, RunInCopy } from './types';

interface Step {
  readonly command: Array<string>;
  readonly env?: Readonly<Record<string, string>>;
}

const recording = 'modules/rules/chains/results.json';

// What plays the whole game on a screen, after the guards, which take minutes too. The window's tests
// update an older app, so the app that they get is not the first build.
const journeys: Array<Step> = [
  { command: ['run', '--cwd', 'testing/core-simulator', 'guards'] },
  { command: ['run', '--cwd', 'apps/workshop-web', 'test:page'] },
  { command: ['run', 'build:desktop', '2'] },
  { command: ['run', '--cwd', 'testing/device-suite', 'test:host'] },
  { command: ['run', '--cwd', 'testing/device-suite', 'test:browser', 'chromium'] },
];

// Runs every check and test that is left in a copy, then plays and pays one fight there. It stops at
// the first that fails. The journeys need a display, Chromium and what the desktop app builds with.
export async function runCopyChecks(
  copy: string,
  run: RunInCopy,
  hasJourneys: boolean,
): Promise<Array<Fault>> {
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
    { command: ['run', 'litestream:install'] },
    { command: ['run', 'test', `--concurrency=${tasks}`] },
    { command: ['run', '--cwd', 'testing/core-simulator', 'test:slow'] },
    { command: ['testing/foundation/src/bin/pay-fight.ts'] },
    ...(hasJourneys ? journeys : []),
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
