import { resolve } from 'node:path';
import { runRulesBuild } from './run-rules-build';

// Names the code that a workshop answer comes from. The commit is null when the working copy has
// changes of its own, or when there is no git to ask.
export async function readWorkingCopy() {
  const root = resolve(import.meta.dir, '../../..');

  const file = await runRulesBuild();

  return { rulesHash: file.hash, commit: readCommit(root) };
}

function readCommit(root: string) {
  const git = Bun.which('git');

  if (git === null) {
    return null;
  }

  const status = Bun.spawnSync([git, 'status', '--porcelain'], { cwd: root });

  if (!status.success || status.stdout.length > 0) {
    return null;
  }

  const head = Bun.spawnSync([git, 'rev-parse', 'HEAD'], { cwd: root });

  return head.success ? head.stdout.toString().trim() : null;
}
