import { buildProgress } from './build-progress';
import { MAX_XP } from './constants';

export function buildDefeatXP(xp: number, killXP: number): number {
  const progress = buildProgress(xp, killXP);
  const loss = Math.round(progress.intoLevel / 10);

  return Math.min(MAX_XP, progress.total - loss) - xp;
}
