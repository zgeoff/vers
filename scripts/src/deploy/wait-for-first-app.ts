import pRetry from 'p-retry';
import { DEPLOY_BOUNDS } from './deploy-bounds';
import { readAppState } from './read-app-state';
import { readCommitRelation } from './read-commit-relation';
import type { AppState, CommitRelation } from './types';

const DELAY_MS = 3000;

export async function waitForFirstApp(app: string): Promise<void> {
  await pRetry(
    async () => {
      const state = await readAppState(app);

      const relation =
        state.deployedSHA === null ? 'missing' : await readCommitRelation(state.deployedSHA);

      if (!isServing(state, relation)) {
        throw new Error(`${app} is not healthy on this commit or a newer one`);
      }
    },
    {
      factor: 1,
      minTimeout: DELAY_MS,
      retries: Number.POSITIVE_INFINITY,
      maxRetryTime: DEPLOY_BOUNDS.firstAppMinutes * 60_000,
    },
  );
}

// a newer release is enough, because a rerun of an older run finds one
export function isServing(state: AppState, relation: CommitRelation): boolean {
  return (
    (relation === 'same' || relation === 'descendant') &&
    state.machines.length > 0 &&
    state.machines.every((machine) => {
      const checks = machine.checks ?? [];

      return (
        machine.state === 'started' &&
        checks.length > 0 &&
        checks.every((check) => check.status === 'passing')
      );
    })
  );
}
