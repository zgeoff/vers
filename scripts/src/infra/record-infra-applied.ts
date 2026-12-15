import {
  INFRA_DEPLOYMENT_ENVIRONMENT,
  buildHeaders,
  deploymentSchema,
  readJSON,
} from './infra-deployment';
import type { GitHubOptions } from './infra-deployment';

interface RecordOptions extends GitHubOptions {
  readonly sha: string;
}

// records that the prod stack now matches the program at sha, as a successful deployment of the
// infra environment, which readLastAppliedSHA reads back
export async function recordInfraApplied(options: Readonly<RecordOptions>): Promise<void> {
  const repositoryURL = `${options.apiURL}/repos/${options.repository}`;
  const deploymentsURL = `${repositoryURL}/deployments`;

  const created = await fetch(deploymentsURL, {
    method: 'POST',
    headers: buildHeaders(options.token),
    body: JSON.stringify({
      auto_merge: false,
      description: 'the prod stack of infra/ matches this commit',
      environment: INFRA_DEPLOYMENT_ENVIRONMENT,
      production_environment: true,
      ref: options.sha,
      required_contexts: [],
      transient_environment: false,
    }),
  });

  const createdBody = await readJSON(created, deploymentsURL);

  const deployment = deploymentSchema.parse(createdBody);
  const statusURL = `${deploymentsURL}/${deployment.id}/statuses`;

  const status = await fetch(statusURL, {
    method: 'POST',
    headers: buildHeaders(options.token),
    body: JSON.stringify({ state: 'success' }),
  });

  await readJSON(status, statusURL);
}
