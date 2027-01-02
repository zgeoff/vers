import { z } from 'zod';

// A deployment of this environment records an apply of a commit's program to the prod stack, by the
// infra job or by a person. A passed run shows no apply: a run that finds no change applies nothing.
export const INFRA_DEPLOYMENT_ENVIRONMENT = 'infra-prod';

export interface GitHubOptions {
  readonly apiURL: string;
  readonly repository: string;
  readonly token: string;
}

export const deploymentSchema = z.object({ id: z.number(), sha: z.string() });
export const statusSchema = z.object({ state: z.string() });

export function buildHeaders(token: string): Record<string, string> {
  return {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
}

export async function readJSON(response: Response, url: string): Promise<unknown> {
  if (!response.ok) {
    const answer = await response.text();

    throw new Error(`the GitHub API answered ${response.status} for ${url}: ${answer}`);
  }

  return response.json();
}
