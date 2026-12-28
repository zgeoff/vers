import type { PlayPoint, Row } from '../types';

export function matches(row: Row, from: PlayPoint) {
  return (
    row.avatar.identity.avatarID === from.avatarID &&
    row.avatar.identity.historyID === from.historyID &&
    (from.generation === undefined || row.avatar.summary.generation === from.generation) &&
    row.avatar.play.lastLinkID === from.lastLinkID
  );
}
