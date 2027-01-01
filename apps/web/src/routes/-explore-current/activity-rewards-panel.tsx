import { useQuery } from '@tanstack/react-query';
import { NodeRewards } from '@vers/game-client/explore';
import { useRewardSlotLedger } from '@vers/idle-client';
import type { RewardSlotLedgerEntry } from '@vers/idle-client';
import { buildActivityRewardsQueryOptions } from '../../lib/activity/build-activity-rewards-query-options';
import { useIsActivityIngested } from '../../lib/activity/use-is-activity-ingested';
import type { OrpcQueryUtils } from '../../lib/rpc/orpc';

interface ActivityRewardsPanelProps {
  readonly activityID: string | undefined;
  readonly orpc: OrpcQueryUtils;
}

export function ActivityRewardsPanel(props: ActivityRewardsPanelProps) {
  const rewardSlotLedger = useRewardSlotLedger();
  const isActivityIngested = useIsActivityIngested(props.activityID);

  const query = useQuery({
    ...buildActivityRewardsQueryOptions(props.orpc, props.activityID ?? ''),
    enabled: props.activityID !== undefined && isActivityIngested,
  });

  if (props.activityID === undefined || query.data === undefined) {
    return null;
  }

  // A ledger built for a different activity describes a run this panel isn't showing, so its
  // counts can't report pending rewards here.
  const pendingCount =
    rewardSlotLedger.activityID === props.activityID
      ? countPendingRewardSlots(rewardSlotLedger.entries, query.data.verifiedHead)
      : 0;

  return (
    <NodeRewards
      items={query.data.items.map((reward) => ({
        affixes: reward.item.affixes.map((affix) => ({
          id: `${affix.affixID}-${affix.groupID}`,
          text: `${affix.affixID} +${affix.value}`,
        })),
        id: `${reward.chainIndex}-${reward.ordinal}`,
        name: `${reward.item.rarityID} ${reward.item.baseID}`,
      }))}
      hasFailed={false}
      pending={
        pendingCount === 0
          ? null
          : `Catching up… ${pendingCount} ${pendingCount === 1 ? 'reward' : 'rewards'} pending.`
      }
    />
  );
}

function countPendingRewardSlots(
  ledger: ReadonlyArray<RewardSlotLedgerEntry>,
  verifiedHead: number,
): number {
  return ledger
    .filter((entry) => entry.version > verifiedHead)
    .reduce((total, entry) => total + entry.count, 0);
}
