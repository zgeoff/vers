import { recordInfraApplied } from '../infra/record-infra-applied';
import { requireEnvVar } from '../utils/require-env-var';

// the runner sets GITHUB_API_URL and GITHUB_REPOSITORY in every step; a person who applies by hand
// sets them, GITHUB_TOKEN and GITHUB_SHA, as the infra runbook shows
const reason = 'the record names its repository and commit from them';
const sha = requireEnvVar('GITHUB_SHA', reason);

await recordInfraApplied({
  apiURL: requireEnvVar('GITHUB_API_URL', reason),
  repository: requireEnvVar('GITHUB_REPOSITORY', reason),
  sha,
  token: requireEnvVar('GITHUB_TOKEN', 'the record passes it through env'),
});

console.log(`recorded that the prod stack of infra/ matches ${sha}`);
