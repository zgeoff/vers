import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { Rules } from '@vers/rules';
import { checkBaseline } from './check-baseline';
import { hashContract } from './hash-contract';

export async function checkRevision(rules: Rules, root: string, ref: string) {
  const git = (...args: Array<string>) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' });

  const revision = git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).trim();
  const path = 'modules/simulation/rules/chains/results.json';

  if (!git('ls-tree', '--name-only', revision, '--', path).trim()) {
    return;
  }

  const previous: unknown = JSON.parse(git('show', `${revision}:${path}`));
  const before = hashContract(JSON.parse(git('show', `${revision}:walls.json`)));

  const inventory: unknown = await Bun.file(resolve(root, 'walls.json')).json();

  const after = hashContract(inventory);

  checkBaseline(rules, previous, before, after);
}
