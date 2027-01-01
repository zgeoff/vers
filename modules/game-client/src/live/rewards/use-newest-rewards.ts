import { useQuery } from '@tanstack/react-query';
import type { ShownAvatar } from '@vers/device-contract';
import { SERVER_KEY } from '../../device/constants';
import { useGameParts } from '../../device/use-game-parts';
import { collectUnsettledCloses } from './collect-unsettled-closes';
import type { PaidReward } from './types';

interface NewestRewards {
  // undefined until the game has answered
  readonly rewards: ReadonlyArray<PaidReward> | undefined;

  // the game gave no list the last time that it was asked, and is asked again
  readonly hasFailed: boolean;
}

const ASK_AGAIN_MS = 10_000;

// The avatar's latest paid fights, the newest first. It asks again after each fight that closes or is
// paid, and until the fight it waits for is among them.
export function useNewestRewards(
  avatar: Pick<ShownAvatar, 'identity' | 'summary'> | null,
  awaitedID: string | null,
): NewestRewards {
  const device = useGameParts().device;
  const accountID = avatar?.identity.accountID ?? '';
  const avatarID = avatar?.identity.avatarID ?? '';

  const unsettled = avatar
    ? collectUnsettledCloses(avatar)
        .map((close) => close.entryID)
        .join(' ')
    : '';

  const query = useQuery({
    queryKey: [SERVER_KEY, 'readRewards', avatarID, unsettled],
    enabled: avatar !== null,
    networkMode: 'always',
    placeholderData: (previous: ReadonlyArray<PaidReward> | null | undefined, asked) =>
      asked?.queryKey[2] === avatarID ? previous : undefined,
    queryFn: async () => {
      const answer = await device.server.readRewards({
        accountID,
        input: { avatarID, cursor: null },
      });

      return answer.kind === 'answered' && answer.value.kind === 'page'
        ? answer.value.rewards
        : null;
    },
    refetchInterval: (asked) => {
      const rewards = asked.state.data;

      if (!rewards) {
        return ASK_AGAIN_MS;
      }

      const isPaid = awaitedID === null || rewards.some((reward) => reward.entryID === awaitedID);

      return isPaid ? false : ASK_AGAIN_MS;
    },
  });

  return { rewards: query.data ?? undefined, hasFailed: query.data === null };
}
