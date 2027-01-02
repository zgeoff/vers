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

// What the game says of a question beyond the player's own goods: the items and the avatars of
// others, and what each craft may add. It asks nothing when there is none of these, and nothing
// while `unnamed` is null.
export function useNames(accountID: string, unnamed: Unnamed | null): NamesRead {
  const device = useGameParts().device;

  const isEmpty =
    unnamed !== null &&
    unnamed.itemIDs.length + unnamed.avatarIDs.length + unnamed.crafts.length === 0;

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
          crafts: [...(unnamed?.crafts ?? [])],
        },
      });

      return answer.kind === 'answered' && hasEveryName(unnamed, answer.value)
        ? answer.value
        : null;
    },
    refetchInterval: (asked) =>
      asked.state.status === 'error' || asked.state.data === null ? ASK_AGAIN_MS : false,
  });

  if (isEmpty) {
    return { named: { items: [], avatars: [], crafts: [] }, hasFailed: false };
  }

  // an item changes owners, so the answer to an earlier question never stands for this one
  const isCurrent = query.isFetchedAfterMount && !query.isError;
  const named = isCurrent ? (query.data ?? null) : null;

  return { named, hasFailed: query.isError || query.data === null };
}

// The game leaves out what is gone, and nobody agrees to goods or a player with no name.
function hasEveryName(unnamed: Unnamed | null, named: NamedGoods): boolean {
  const itemIDs = new Set(
    named.items.filter((row) => row.ownerName !== null).map((row) => row.item.id),
  );

  const avatarIDs = new Set(named.avatars.map((avatar) => avatar.avatarID));
  const craftedIDs = new Set(named.crafts.map((craft) => craft.itemID));

  return (
    (unnamed?.itemIDs ?? []).every((itemID) => itemIDs.has(itemID)) &&
    (unnamed?.avatarIDs ?? []).every((avatarID) => avatarIDs.has(avatarID)) &&
    (unnamed?.crafts ?? []).every((craft) => craftedIDs.has(craft.itemID))
  );
}
