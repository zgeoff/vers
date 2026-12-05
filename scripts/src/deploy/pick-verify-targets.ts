import type { DeployTarget } from './types';

// A run verifies the apps it deployed. An app it never touched can fail for a reason that is not
// this run's, such as Fly refusing to wake a suspended machine, so it stays out. A null list is a
// manual run, which verifies every app.
export function pickVerifyTargets(
  targets: ReadonlyArray<DeployTarget>,
  deployed: ReadonlyArray<string> | null,
): ReadonlyArray<DeployTarget> {
  return deployed === null ? targets : targets.filter((target) => deployed.includes(target.app));
}
