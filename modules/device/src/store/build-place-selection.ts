import type { PlaySelection } from '../types';

export function buildPlaceSelection(
  avatarID: string,
  linkIDs: ReadonlyArray<string | null>,
): PlaySelection {
  return {
    table: 'place',
    ids: linkIDs.filter((id) => id !== null).map((id) => [avatarID, id] as const),
  };
}
