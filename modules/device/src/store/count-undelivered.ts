import type { AvatarRow } from '../types';

export function countUndelivered(row: AvatarRow | undefined) {
  return row ? row.tip.playedMs - row.stored.playedMs : 0;
}
