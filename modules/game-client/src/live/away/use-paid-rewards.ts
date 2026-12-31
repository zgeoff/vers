import { useQuery } from '@tanstack/react-query';
import type { DeviceLink } from '@vers/device-contract';
import { SERVER_KEY } from '../../device/constants';
import { useGameParts } from '../../device/use-game-parts';
import type { PaidReward } from '../rewards/types';

interface PaidFights {
  readonly accountID: string;
  readonly avatarID: string;
  readonly entryIDs: ReadonlyArray<string>;
}

const ASK_AGAIN_MS = 10_000;

// What the game paid for each of these fights. Undefined until it has answered for all of them.
export function usePaidRewards(fights: PaidFights): ReadonlyArray<PaidReward> | undefined {
  const device = useGameParts().device;

  const query = useQuery({
    queryKey: [SERVER_KEY, 'readRewards', fights.avatarID, 'paid', ...fights.entryIDs],
    enabled: fights.entryIDs.length > 0,
    networkMode: 'always',
    queryFn: () => readPaidRewards(device, fights),
    refetchInterval: (asked) => (asked.state.data ? false : ASK_AGAIN_MS),
  });

  return query.data ?? undefined;
}

const MOST_STARTS = 3;

interface PaidDevice extends Pick<DeviceLink, 'askForNews'> {
  readonly server: Pick<DeviceLink['server'], 'readRewards'>;
}

// When the game was restored between two pages, what was read before says nothing, so the read starts
// again. Null when the game doesn't list each of the fights yet.
async function readPaidRewards(
  device: PaidDevice,
  fights: PaidFights,
): Promise<ReadonlyArray<PaidReward> | null> {
  for (let count = 0; count < MOST_STARTS; count += 1) {
    const read = await readPages(device.server, fights);

    if (read !== 'restart') {
      return read;
    }

    await device.askForNews();
  }

  return null;
}

// from the newest back, until the last fight that it looks for
async function readPages(
  server: PaidDevice['server'],
  fights: PaidFights,
): Promise<ReadonlyArray<PaidReward> | 'restart' | null> {
  const awaited = new Set(fights.entryIDs);

  const found: Array<PaidReward> = [];
  let cursor: string | null = null;

  do {
    const answer: Awaited<ReturnType<typeof server.readRewards>> = await server.readRewards({
      accountID: fights.accountID,
      input: { avatarID: fights.avatarID, cursor },
    });

    if (answer.kind !== 'answered') {
      return null;
    }

    if (answer.value.kind !== 'page') {
      return answer.value.kind === 'restart' ? 'restart' : null;
    }

    found.push(...answer.value.rewards.filter((reward) => awaited.has(reward.entryID)));

    cursor = answer.value.nextCursor;
  } while (cursor !== null && found.length < awaited.size);

  return found.length < awaited.size ? null : found;
}
