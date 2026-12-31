import { useQuery } from '@tanstack/react-query';
import type { DeviceLink, DeviceOutputs } from '@vers/device-contract';
import { SERVER_KEY } from '../../device/constants';
import { useGameParts } from '../../device/use-game-parts';

type RewardsAnswer = Extract<DeviceOutputs['server']['readRewards'], { kind: 'answered' }>['value'];

export type Reward = Extract<RewardsAnswer, { kind: 'page' }>['rewards'][number];

interface RewardInput {
  readonly accountID: string;
  readonly avatarID: string;
  readonly entryID: string;
  readonly isPaid: boolean;
}

const ASK_AGAIN_MS = 10_000;

// What one paid fight gave. Undefined until the game has said it, and asked for again until then.
export function useFightReward(input: RewardInput): Reward | undefined {
  const device = useGameParts().device;

  const query = useQuery({
    queryKey: [SERVER_KEY, 'readRewards', input.avatarID, input.entryID],
    enabled: input.isPaid,
    networkMode: 'always',
    staleTime: Infinity,
    retry: false,
    queryFn: () => readReward(device, input),
    refetchInterval: (asked) => (asked.state.data ? false : ASK_AGAIN_MS),
  });

  return query.data ?? undefined;
}

async function readReward(
  device: Pick<DeviceLink, 'server'>,
  input: RewardInput,
): Promise<Reward | null> {
  let cursor: string | null = null;

  do {
    const answer: DeviceOutputs['server']['readRewards'] = await device.server.readRewards({
      accountID: input.accountID,
      input: { avatarID: input.avatarID, cursor },
    });

    if (answer.kind !== 'answered' || answer.value.kind === 'restart') {
      return null;
    }

    const found = answer.value.rewards.find((reward) => reward.entryID === input.entryID);

    if (found) {
      return found;
    }

    cursor = answer.value.nextCursor;
  } while (cursor !== null);

  return null;
}
