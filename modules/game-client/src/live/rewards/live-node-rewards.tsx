import type { ShownAvatar } from '@vers/device-contract';
import { useContent } from '../../device/reads/use-content';
import { usePlayStore } from '../../device/state/use-play-store';
import { NodeRewards } from '../../explore';
import { collectRewardTotals } from '../away/collect-reward-totals';
import { NO_WORDS } from '../items/constants';
import { buildRewardItems } from './build-reward-items';
import { collectRunRewards } from './collect-run-rewards';
import { collectUnsettledCloses } from './collect-unsettled-closes';
import { useNewestRewards } from './use-newest-rewards';

interface LiveNodeRewardsProps {
  readonly avatar: ShownAvatar;
  readonly nodeID: string;
}

// What the run has given, and how many fights still wait for their pay. A fight that the player saw
// end on another node is left out.
export function LiveNodeRewards(props: Readonly<LiveNodeRewardsProps>) {
  const words = useContent().data ?? NO_WORDS;
  const closedAt = usePlayStore((state) => state.closedAt);
  const newest = useNewestRewards(props.avatar, null);
  const given = collectRunRewards(newest.rewards ?? [], closedAt, props.nodeID);

  const unsettled = collectUnsettledCloses(props.avatar).filter(
    (close) => (closedAt.get(close.entryID) ?? props.nodeID) === props.nodeID,
  );

  return (
    <NodeRewards
      hasFailed={newest.hasFailed}
      items={buildRewardItems(collectRewardTotals(given), words)}
      pending={formatPending(unsettled.length)}
    />
  );
}

function formatPending(fights: number): string | null {
  if (fights === 0) {
    return null;
  }

  return fights === 1
    ? '1 fight waits for its rewards.'
    : `${fights} fights wait for their rewards.`;
}
