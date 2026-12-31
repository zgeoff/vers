import { $ } from 'bun';
import type { CommitRelation } from './types';

interface ReadCommitRelationOptions {
  readonly cwd?: string;

  readonly head?: string;
}

export async function readCommitRelation(
  baseSHA: string,
  options?: ReadCommitRelationOptions,
): Promise<CommitRelation> {
  const cwd = options?.cwd ?? process.cwd();
  const head = options?.head ?? 'HEAD';

  const isHeld = await probeCommit(baseSHA, cwd);

  // a rerun of an older run checks out that run's history, which lacks each newer commit
  if (!isHeld) {
    const isFetched = await runFetch(baseSHA, cwd);

    if (!isFetched) {
      return 'missing';
    }
  }

  const [baseIsAncestor, headIsAncestor] = await Promise.all([
    probeAncestor(baseSHA, head, cwd),
    probeAncestor(head, baseSHA, cwd),
  ]);

  if (baseIsAncestor && headIsAncestor) {
    return 'same';
  }

  if (baseIsAncestor) {
    return 'ancestor';
  }

  if (headIsAncestor) {
    return 'descendant';
  }

  return 'diverged';
}

async function probeCommit(sha: string, cwd: string): Promise<boolean> {
  const result = await $`git cat-file -e ${`${sha}^{commit}`}`.cwd(cwd).nothrow().quiet();

  return result.exitCode === 0;
}

async function runFetch(sha: string, cwd: string): Promise<boolean> {
  const args = ['fetch', '--quiet', '--no-tags', '--filter=blob:none', 'origin', sha];

  const result = await $`git ${args}`.cwd(cwd).nothrow().quiet();

  return result.exitCode === 0;
}

async function probeAncestor(older: string, newer: string, cwd: string): Promise<boolean> {
  const result = await $`git merge-base --is-ancestor ${older} ${newer}`.cwd(cwd).nothrow().quiet();

  return result.exitCode === 0;
}
