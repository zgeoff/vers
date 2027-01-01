import type { ShownAvatar } from '@vers/device-contract';
import type { ComponentProps } from 'react';
import { useContent } from '../../device/reads/use-content';
import { RunOutcomePanel } from '../../fight';
import { NO_WORDS } from '../items/constants';
import type { ContentWords } from '../items/types';
import { buildRewardItems } from '../rewards/build-reward-items';
import type { PaidReward } from '../rewards/types';
import { useNewestRewards } from '../rewards/use-newest-rewards';
import type { RunOutcome } from './pick-run-outcome';

interface EndedRunProps extends Omit<ComponentProps<typeof RunOutcomePanel>, 'outcome'> {
  readonly avatar: ShownAvatar;
  readonly outcome: RunOutcome;
}

export function EndedRun(props: Readonly<EndedRunProps>) {
  const { avatar, outcome, ...panelProps } = props;
  const words = useContent().data ?? NO_WORDS;
  const paidAvatar = outcome.state === 'paid' ? avatar : null;
  const newest = useNewestRewards(paidAvatar, outcome.entryID);
  const reward = newest.rewards?.find((paid) => paid.entryID === outcome.entryID);

  return (
    <RunOutcomePanel
      {...panelProps}
      outcome={{
        kind: outcome.kind,
        xp: outcome.xp ?? reward?.xp ?? null,
        rewards:
          outcome.state === 'paid'
            ? pickRewards(reward, newest.hasFailed, words)
            : { kind: outcome.state },
      }}
    />
  );
}

function pickRewards(reward: PaidReward | undefined, hasFailed: boolean, words: ContentWords) {
  if (reward) {
    return { kind: 'read', items: buildRewardItems(reward, words) } as const;
  }

  return { kind: hasFailed ? 'failed' : 'reading' } as const;
}
