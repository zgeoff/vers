import { planCutoverFinish } from './plan-cutover-finish';
import type { CutoverFinishPlan } from './plan-cutover-finish';
import type { AppMachine, CommitRelation } from './types';

interface GreenRelations {
  // the green SHA's relation to the recorded release's SHA
  readonly toRecorded: CommitRelation;

  // the green SHA's relation to the commit this run deploys
  readonly toHead: CommitRelation;
}

// A green group newer than the recorded release is the one a half-done cutover left serving, so
// the run finishes that cutover. A green group newer than this run's own commit is not this run's
// to replace, and an older one must never displace the recorded release.
export function planUnrecordedCutoverFinish(
  machines: ReadonlyArray<AppMachine>,
  greenSHA: string,
  relations: GreenRelations,
): CutoverFinishPlan {
  if (relations.toRecorded !== 'descendant') {
    return { kind: 'none' };
  }

  if (relations.toHead !== 'ancestor' && relations.toHead !== 'same') {
    return { kind: 'none' };
  }

  return planCutoverFinish(machines, greenSHA);
}
