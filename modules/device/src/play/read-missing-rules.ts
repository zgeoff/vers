import type { Run } from '../types';

const missing = new WeakMap<Run, Set<string>>();

export function readMissingRules(run: Run): Set<string> {
  const avatarIDs = missing.get(run) ?? new Set<string>();

  missing.set(run, avatarIDs);

  return avatarIDs;
}
