import { z } from 'zod';
import {
  INFRA_DEPLOYMENT_ENVIRONMENT,
  buildHeaders,
  deploymentSchema,
  readJSON,
  statusSchema,
} from './infra-deployment';
import type { GitHubOptions } from './infra-deployment';

const DEPLOYMENTS_PER_PAGE = 10;
const deploymentListSchema = z.array(deploymentSchema);
const statusListSchema = z.array(statusSchema);

// the newest commit whose apply the infra environment records as a success: the prod stack matches
// that commit's program. Undefined when no apply is recorded yet.
export async function readLastAppliedSHA(
  options: Readonly<GitHubOptions>,
): Promise<string | undefined> {
  const query = new URLSearchParams({
    environment: INFRA_DEPLOYMENT_ENVIRONMENT,
    per_page: String(DEPLOYMENTS_PER_PAGE),
  });

  const repositoryURL = `${options.apiURL}/repos/${options.repository}`;
  const listURL = `${repositoryURL}/deployments?${query.toString()}`;

  const listResponse = await fetch(listURL, { headers: buildHeaders(options.token) });
  const listBody = await readJSON(listResponse, listURL);

  const deployments = deploymentListSchema.parse(listBody);

  for (const deployment of deployments) {
    const statusURL = `${repositoryURL}/deployments/${deployment.id}/statuses?per_page=1`;

    const statusResponse = await fetch(statusURL, { headers: buildHeaders(options.token) });
    const statusBody = await readJSON(statusResponse, statusURL);

    const [latest] = statusListSchema.parse(statusBody);

    if (latest?.state === 'success') {
      return deployment.sha;
    }
  }

  return undefined;
}
