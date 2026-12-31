import pRetry from 'p-retry';
import { readAppState } from './read-app-state';
import { readCommitRelation } from './read-commit-relation';
import type { AppState, CommitRelation } from './types';

const DELAY_MS = 3000;

// about 8 minutes, which leaves the 15-minute deploy job time for its own rollout
const MOST_RETRIES = 160;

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
    { factor: 1, minTimeout: DELAY_MS, retries: MOST_RETRIES },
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
