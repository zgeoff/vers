import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Rules } from '@vers/rules';
import { LOWEST_APP_NUMBER } from '@vers/rules/fixtures';
import { z } from 'zod';
import { checkBaseline } from './check-baseline';
import { checkSignatures } from './check-signatures';

const recording = z.looseObject({ results: z.looseObject({ lowestAppNumber: z.int() }) });

export function checkRevision(rules: Rules, root: string, ref: string) {
  const git = (...args: Array<string>) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' });

  const revision = git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).trim();
  const path = 'modules/rules/chains/results.json';
  const types = 'modules/rules/src/types.ts';

  if (!git('ls-tree', '--name-only', revision, '--', path).trim()) {
    return;
  }

  const previous: unknown = JSON.parse(git('show', `${revision}:${path}`));

  checkSignatures(
    {
      source: git('show', `${revision}:${types}`),
      lowestAppNumber: recording.parse(previous).results.lowestAppNumber,
    },
    { source: readFileSync(resolve(root, types), 'utf8'), lowestAppNumber: LOWEST_APP_NUMBER },
  );

  checkBaseline(rules, previous);
}
