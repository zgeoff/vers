import type { AvatarRow, Place, PlayRows } from '../types';
import { pickRows } from './pick-rows';

export function pickPlace(rows: PlayRows, row: AvatarRow, linkID: string | null): Place | null {
  if (linkID === null) {
    return row.origin;
  }

  const avatarID = row.avatar.identity.avatarID;

  const found = pickRows(rows, 'place').find(
    (place) => place.id[0] === avatarID && place.id[1] === linkID,
  );

  return found?.value ?? null;
}
