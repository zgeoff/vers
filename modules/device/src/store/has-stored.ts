import type { AvatarRow, Place, SavedAvatar } from '../types';

export function hasStored(row: AvatarRow, target: SavedAvatar, place: Place | null) {
  if (
    row.avatar.identity.accountID !== target.identity.accountID ||
    row.avatar.identity.avatarID !== target.identity.avatarID ||
    row.avatar.identity.historyID !== target.identity.historyID ||
    row.avatar.summary.generation !== target.summary.generation ||
    row.avatar.sent.endedBy !== null
  ) {
    return false;
  }

  if (target.play.lastLinkID === null) {
    return row.avatar.sent.lastStoredID === null;
  }

  return place !== null && place.position <= row.stored.position;
}
