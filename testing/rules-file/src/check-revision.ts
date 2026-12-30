import { execFileSync } from 'node:child_process';
import type { Rules } from '@vers/rules';
import { checkBaseline } from './check-baseline';

export function checkRevision(rules: Rules, root: string, ref: string) {
  const git = (...args: Array<string>) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' });

  const revision = git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).trim();
  const path = 'modules/simulation/rules/chains/results.json';

  if (!git('ls-tree', '--name-only', revision, '--', path).trim()) {
    return;
  }

  const previous: unknown = JSON.parse(git('show', `${revision}:${path}`));

  checkBaseline(rules, previous);
}
