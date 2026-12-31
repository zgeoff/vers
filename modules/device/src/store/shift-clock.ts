import type { AvatarRow } from '../types';

export function shiftClock(row: AvatarRow, deltaMs: number): AvatarRow {
  const avatar = row.avatar;
  const play = avatar.play;
  const sent = avatar.sent;
  const summary = avatar.summary;
  const absence = summary.absence;

  return {
    ...row,
    shiftMs: row.shiftMs + deltaMs,
    cutoffs: row.cutoffs.map((group) => ({ ...group, cutoffMs: group.cutoffMs - deltaMs })),
    avatar: {
      ...avatar,
      play: { ...play, playedUntilMs: play.playedUntilMs - deltaMs },
      sent: { ...sent, newsAtMs: sent.newsAtMs - deltaMs },
      summary: {
        ...summary,
        absence: absence && {
          ...absence,
          fromMs: absence.fromMs - deltaMs,
          cutoffMs: absence.cutoffMs === null ? null : absence.cutoffMs - deltaMs,
        },
      },
    },
  };
}
