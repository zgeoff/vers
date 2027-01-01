import type { PaidReward } from './types';

// What the latest run on a node has given, the newest first. The page knows where a fight was only
// when the player saw it end. One that it can't place belongs to the run when it came after one that
// does, or when the page has seen none of the run.
export function collectRunRewards(
  rewards: ReadonlyArray<PaidReward>,
  closedAt: ReadonlyMap<string, string>,
  nodeID: string,
): ReadonlyArray<PaidReward> {
  const isElsewhere = (reward: PaidReward) => (closedAt.get(reward.entryID) ?? nodeID) !== nodeID;
  const newest = rewards.findIndex((reward) => !isElsewhere(reward));

  if (newest === -1) {
    return [];
  }

  const possible = rewards.slice(newest);
  const before = possible.findIndex((reward) => isElsewhere(reward));
  const run = before === -1 ? possible : possible.slice(0, before);
  const first = run.findLastIndex((reward) => closedAt.has(reward.entryID));

  return run.slice(0, Math.max(first, 0) + 1);
}
