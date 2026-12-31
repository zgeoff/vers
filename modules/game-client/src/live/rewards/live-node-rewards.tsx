import type { ShownAvatar } from '@vers/device-contract';
import { useContent } from '../../device/reads/use-content';
import { usePlayStore } from '../../device/state/use-play-store';
import { NodeRewards } from '../../explore';
import { buildRewardItems } from './build-reward-items';
import { collectUnsettledCloses } from './collect-unsettled-closes';
import { useNewestRewards } from './use-newest-rewards';

interface LiveNodeRewardsProps {
  readonly avatar: ShownAvatar;
  readonly nodeID: string;
}

// What the last paid fight gave, and how many fights still wait for their pay. A fight that the
// player saw end on another node is left out.
export function LiveNodeRewards(props: Readonly<LiveNodeRewardsProps>) {
  const titles = useContent().data?.titles ?? [];
  const closedAt = usePlayStore((state) => state.closedAt);
  const rewards = useNewestRewards(props.avatar, null) ?? [];
  const isHere = (entryID: string) => (closedAt.get(entryID) ?? props.nodeID) === props.nodeID;
  const newest = rewards.find((reward) => isHere(reward.entryID));
  const unsettled = collectUnsettledCloses(props.avatar);

  return (
    <NodeRewards
      items={newest ? buildRewardItems(newest, titles) : []}
      pendingCount={unsettled.filter((close) => isHere(close.entryID)).length}
    />
  );
}
