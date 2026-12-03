import { z } from 'zod';

interface LastPassedPushOptions {
  readonly apiURL: string;
  readonly repository: string;
  readonly token: string;
}

const runSchema = z.object({ head_sha: z.string() });
const runListSchema = z.object({ workflow_runs: z.array(runSchema) });

// the newest commit whose push run of Main on main passed; the run that asks has not passed yet
export async function readLastPassedPushSHA(
  options: Readonly<LastPassedPushOptions>,
): Promise<string | undefined> {
  const query = new URLSearchParams({
    branch: 'main',
    event: 'push',
    per_page: '1',
    status: 'success',
  });

  const runsURL = `${options.apiURL}/repos/${options.repository}/actions/workflows/main.yml/runs`;
  const url = `${runsURL}?${query.toString()}`;

  const response = await fetch(url, {
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${options.token}` },
  });

  if (!response.ok) {
    const answer = await response.text();

    throw new Error(`the GitHub API answered ${response.status} for ${url}: ${answer}`);
  }

  const body: unknown = await response.json();

  const runs = runListSchema.parse(body);

  return runs.workflow_runs[0]?.head_sha;
}
