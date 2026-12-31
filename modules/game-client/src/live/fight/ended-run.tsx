import type { ShownAvatar } from '@vers/device-contract';
import type { ComponentProps } from 'react';
import { useContent } from '../../device/reads/use-content';
import { RunOutcomePanel } from '../../fight';
import { buildRewardItems } from '../rewards/build-reward-items';
import type { PaidReward, Titles } from '../rewards/types';
import { useNewestRewards } from '../rewards/use-newest-rewards';
import type { RunOutcome } from './pick-run-outcome';

interface EndedRunProps extends Omit<ComponentProps<typeof RunOutcomePanel>, 'outcome'> {
  readonly avatar: ShownAvatar;
  readonly outcome: RunOutcome;
}

export function EndedRun(props: Readonly<EndedRunProps>) {
  const { avatar, outcome, ...panelProps } = props;
  const titles = useContent().data?.titles ?? [];
  const paidAvatar = outcome.state === 'paid' ? avatar : null;
  const rewards = useNewestRewards(paidAvatar, outcome.entryID);
  const reward = rewards?.find((paid) => paid.entryID === outcome.entryID);

  return (
    <RunOutcomePanel
      {...panelProps}
      outcome={{
        kind: outcome.kind,
        xp: outcome.xp ?? reward?.xp ?? null,
        rewards: pickRewards(outcome.state, reward, titles),
      }}
    />
  );
}

function pickRewards(state: RunOutcome['state'], reward: PaidReward | undefined, titles: Titles) {
  if (state !== 'paid') {
    return { kind: state };
  }

  return reward
    ? { kind: 'read' as const, items: buildRewardItems(reward, titles) }
    : { kind: 'reading' as const };
}
