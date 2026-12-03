import { appendFile } from 'node:fs/promises';
import { readInfraChange } from '../infra/read-infra-change';
import { readLastAppliedSHA } from '../infra/read-last-applied-sha';
import { requireEnvVar } from '../utils/require-env-var';

// the runner sets GITHUB_API_URL, GITHUB_REPOSITORY and GITHUB_OUTPUT in every step
const reason = 'the infra-change step reads its run from them';

const appliedSHA = await readLastAppliedSHA({
  apiURL: requireEnvVar('GITHUB_API_URL', reason),
  repository: requireEnvVar('GITHUB_REPOSITORY', reason),
  token: requireEnvVar('GITHUB_TOKEN', 'the infra-change step passes it through env'),
});

const change = await readInfraChange({
  beforeSHA: requireEnvVar('BEFORE', 'it is the drift base until an apply is recorded'),
  appliedSHA,
});

await appendFile(
  requireEnvVar('GITHUB_OUTPUT', 'the outcome goes in the step outputs'),
  `base=${change.base}\nchanged=${String(change.changed)}\n`,
);

const summary = change.changed
  ? `the program changed since ${change.base}, so this run applies infra`
  : `the program did not change since ${change.base}, or this commit is not newer, so this run applies nothing`;

console.log(summary);
