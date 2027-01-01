import type { PaidReward } from './types';

// What the run on a node has given, from the avatar's latest rewards, the newest first. The page
// knows where a fight was only when the player saw it end. One that it can't place belongs to the run
// when a later fight than it does, or when the page has seen none of the run.
export function collectRunRewards(
  rewards: ReadonlyArray<PaidReward>,
  closedAt: ReadonlyMap<string, string>,
  nodeID: string,
): ReadonlyArray<PaidReward> {
  const possible = rewards.filter((reward) => (closedAt.get(reward.entryID) ?? nodeID) === nodeID);
  const first = possible.findLastIndex((reward) => closedAt.has(reward.entryID));

  return possible.slice(0, Math.max(first, 0) + 1);
}
