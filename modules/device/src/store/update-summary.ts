import type { AvatarRow, SavedSummary } from '../types';

export function updateSummary(row: AvatarRow, change: Partial<SavedSummary>): AvatarRow {
  const avatar = row.avatar;

  return { ...row, avatar: { ...avatar, summary: { ...avatar.summary, ...change } } };
}
