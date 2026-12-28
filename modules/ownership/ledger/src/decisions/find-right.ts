import type { State } from './types';

export function findRight(
  state: Pick<State, 'items' | 'holds' | 'avatars'>,
  avatarID: string,
  itemID: string,
) {
  if (
    !state.avatars.some((row) => row.id === avatarID && !row.deleted) ||
    state.holds.some((row) => row.itemID === itemID && row.endedAtMs === null)
  ) {
    return null;
  }

  const owned = state.items.find((row) => row.item.id === itemID && row.owner === avatarID);

  return owned ? { item: owned.item, lentBy: null } : null;
}
