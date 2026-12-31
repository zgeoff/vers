import type { PaidReward } from '../rewards/types';

// the rewards of many fights as one, with each counted thing added up
export function collectRewardTotals(
  rewards: ReadonlyArray<PaidReward>,
): Pick<PaidReward, 'counts' | 'items'> {
  const amounts = new Map<string, number>();

  for (const count of rewards.flatMap((reward) => reward.counts)) {
    amounts.set(count.name, (amounts.get(count.name) ?? 0) + count.amount);
  }

  return {
    items: rewards.flatMap((reward) => reward.items),
    counts: [...amounts].map(([name, amount]) => ({ name, amount })),
  };
}
