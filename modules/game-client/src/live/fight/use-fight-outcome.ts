import type { ShownAvatar } from '@vers/device-contract';
import { useContent } from '../../device/reads/use-content';
import type { FightOutcome } from '../../fight';
import { NO_WORDS } from '../items/constants';
import type { ContentWords } from '../items/types';
import { buildRewardItems } from '../rewards/build-reward-items';
import type { PaidReward } from '../rewards/types';
import { useNewestRewards } from '../rewards/use-newest-rewards';
import type { RunOutcome } from './types';

// What the fight gave, as the panels show it. It asks the game once the fight is paid.
export function useFightOutcome(avatar: ShownAvatar, outcome: RunOutcome): FightOutcome {
  const words = useContent().data ?? NO_WORDS;
  const paidAvatar = outcome.state === 'paid' ? avatar : null;
  const newest = useNewestRewards(paidAvatar, outcome.entryID);
  const reward = newest.rewards?.find((paid) => paid.entryID === outcome.entryID);

  return {
    kind: outcome.kind,
    ending: outcome.ending,
    xp: outcome.xp ?? reward?.xp ?? null,
    rewards:
      outcome.state === 'paid'
        ? pickRewards(reward, newest.hasFailed, words)
        : { kind: outcome.state },
  };
}

function pickRewards(
  reward: PaidReward | undefined,
  hasFailed: boolean,
  words: ContentWords,
): FightOutcome['rewards'] {
  if (reward) {
    return { kind: 'read', items: buildRewardItems(reward, words) };
  }

  return { kind: hasFailed ? 'failed' : 'reading' };
}
