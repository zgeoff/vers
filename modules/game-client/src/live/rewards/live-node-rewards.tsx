import type { ShownAvatar } from '@vers/device-contract';
import { useContent } from '../../device/reads/use-content';
import { NodeRewards } from '../../explore';
import { buildRewardItems } from './build-reward-items';
import { collectUnsettledCloses } from './collect-unsettled-closes';
import { useNewestRewards } from './use-newest-rewards';

// what the last paid fight gave, and how many fights still wait for their pay
export function LiveNodeRewards(props: Readonly<{ avatar: ShownAvatar }>) {
  const titles = useContent().data?.titles ?? [];
  const [newest] = useNewestRewards(props.avatar, null) ?? [];

  return (
    <NodeRewards
      items={newest ? buildRewardItems(newest, titles) : []}
      pendingCount={collectUnsettledCloses(props.avatar).length}
    />
  );
}
