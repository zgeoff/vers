import type { Row, SavedAvatar } from '../types';

export function hasStored(row: Row | undefined, target: SavedAvatar) {
  if (
    !row ||
    row.avatar.identity.accountID !== target.identity.accountID ||
    row.avatar.identity.avatarID !== target.identity.avatarID ||
    row.avatar.identity.historyID !== target.identity.historyID ||
    row.avatar.summary.generation !== target.summary.generation ||
    row.avatar.sent.endedBy !== null
  ) {
    return false;
  }

  const linkID = target.play.lastLinkID;

  if (linkID === null) {
    return row.avatar.sent.lastStoredID === null;
  }

  const prefix = row.positions.get(linkID);

  return prefix !== undefined && prefix.position <= row.stored;
}
