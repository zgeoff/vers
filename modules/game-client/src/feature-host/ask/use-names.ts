import { useQuery } from '@tanstack/react-query';
import { SERVER_KEY } from '../../device/constants';
import { useGameParts } from '../../device/use-game-parts';
import type { NamedGoods, Unnamed } from './types';

interface NamesRead {
  // null until the game has answered
  readonly named: NamedGoods | null;

  // the game gave no names the last time that it was asked, and is asked again
  readonly hasFailed: boolean;
}

const ASK_AGAIN_MS = 10_000;

// What the game calls the items and the avatars in a question that aren't the player's own. It asks
// nothing when there are none, and nothing while `unnamed` is null.
export function useNames(accountID: string, unnamed: Unnamed | null): NamesRead {
  const device = useGameParts().device;
  const isEmpty = unnamed?.itemIDs.length === 0 && unnamed.avatarIDs.length === 0;

  const query = useQuery({
    queryKey: [SERVER_KEY, 'readNames', accountID, unnamed],
    enabled: unnamed !== null && !isEmpty,
    networkMode: 'always',
    retry: false,
    queryFn: async (): Promise<NamedGoods | null> => {
      const answer = await device.server.readNames({
        accountID,
        input: {
          itemIDs: [...(unnamed?.itemIDs ?? [])],
          avatarIDs: [...(unnamed?.avatarIDs ?? [])],
        },
      });

      return answer.kind === 'answered' ? answer.value : null;
    },
    refetchInterval: (asked) =>
      asked.state.status === 'error' || asked.state.data === null ? ASK_AGAIN_MS : false,
  });

  if (isEmpty) {
    return { named: { items: [], avatars: [] }, hasFailed: false };
  }

  return { named: query.data ?? null, hasFailed: query.isError || query.data === null };
}
