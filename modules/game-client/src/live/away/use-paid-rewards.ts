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

type PaidRewards =
  | { readonly kind: 'read'; readonly rewards: ReadonlyArray<PaidReward> }

  // the game doesn't list each of the fights yet
  | { readonly kind: 'waiting' }
  | { readonly kind: 'failed' };

const ASK_AGAIN_MS = 10_000;

// what the game paid for each of these fights, which it is asked until it has answered for them all
export function usePaidRewards(fights: PaidFights): PaidRewards {
  const device = useGameParts().device;

  const query = useQuery({
    queryKey: [SERVER_KEY, 'readRewards', fights.avatarID, 'paid', ...fights.entryIDs],
    enabled: fights.entryIDs.length > 0,
    networkMode: 'always',
    queryFn: () => readPaidRewards(device, fights),
    refetchInterval: (asked) => (asked.state.data?.kind === 'read' ? false : ASK_AGAIN_MS),
  });

  return query.data ?? { kind: 'waiting' };
}

const MOST_STARTS = 3;

interface PaidDevice extends Pick<DeviceLink, 'askForNews'> {
  readonly server: Pick<DeviceLink['server'], 'readRewards'>;
}

// When the game was restored between two pages, what was read before says nothing, so the read starts
// again.
async function readPaidRewards(device: PaidDevice, fights: PaidFights): Promise<PaidRewards> {
  for (let count = 0; count < MOST_STARTS; count += 1) {
    const read = await readPages(device.server, fights);

    if (read.kind !== 'restart') {
      return read;
    }

    await device.askForNews();
  }

  return { kind: 'waiting' };
}

// from the newest back, until the last fight that it looks for
async function readPages(
  server: PaidDevice['server'],
  fights: PaidFights,
): Promise<PaidRewards | { readonly kind: 'restart' }> {
  const awaited = new Set(fights.entryIDs);

  const found: Array<PaidReward> = [];
  let cursor: string | null = null;

  do {
    const answer: Awaited<ReturnType<typeof server.readRewards>> = await server.readRewards({
      accountID: fights.accountID,
      input: { avatarID: fights.avatarID, cursor },
    });

    if (answer.kind !== 'answered') {
      return { kind: 'failed' };
    }

    if (answer.value.kind !== 'page') {
      return { kind: answer.value.kind === 'restart' ? 'restart' : 'waiting' };
    }

    found.push(...answer.value.rewards.filter((reward) => awaited.has(reward.entryID)));

    cursor = answer.value.nextCursor;
  } while (cursor !== null && found.length < awaited.size);

  return found.length < awaited.size ? { kind: 'waiting' } : { kind: 'read', rewards: found };
}
