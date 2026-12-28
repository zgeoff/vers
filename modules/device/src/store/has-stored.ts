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

export function removeSent(row: Row, beforeMs: number) {
  row.links = row.links.filter((link) => link.position > row.stored || link.atMs >= beforeMs);

  const boundary = (row.links[0]?.position ?? row.tip + 1) - 1;

  const retained = new Set(row.avatar.summary.closes.map((close) => close.entryID));

  for (const [id, entry] of row.positions) {
    if (id !== null && entry.position < boundary && !retained.has(id)) {
      row.positions.delete(id);
    }
  }
}
