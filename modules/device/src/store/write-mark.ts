import type { AvatarRow, Draft } from '../types';
import { buildNumber } from './build-number';
import type { Mark } from './types';

export function writeMark(draft: Draft, row: AvatarRow, mark: Mark): AvatarRow {
  const summary = row.avatar.summary;
  const previous = summary.absence;
  const play = row.avatar.play;
  const reachedMs = play.playedUntilMs + (play.openStage ? row.lastStepMs : 0);

  if (
    (mark.returning &&
      previous &&
      previous.cutoffMs !== null &&
      (!mark.cold || reachedMs < previous.cutoffMs || mark.nowMs <= previous.cutoffMs)) ||
    (!mark.returning && previous?.cutoffMs === null)
  ) {
    return row;
  }

  const isPending =
    previous !== null && previous.cutoffMs !== null && previous.cutoffMs > reachedMs;

  // a game that closed with no signal was away from the end of its play
  const fromMs = mark.returning ? reachedMs : mark.nowMs;

  const own =
    mark.returning && previous?.cutoffMs === null
      ? previous
      : { id: String(buildNumber(draft)), fromMs, skippedMs: 0 };

  return {
    ...row,
    cutoffs: isPending
      ? [...row.cutoffs, { id: previous.id, cutoffMs: previous.cutoffMs }]
      : row.cutoffs,
    avatar: {
      ...row.avatar,
      summary: { ...summary, absence: { ...own, cutoffMs: mark.returning ? mark.nowMs : null } },
    },
  };
}
