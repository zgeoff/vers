import { buildProgress } from './build-progress';

export function buildDefeatXP(xp: number, killXP: number): number {
  const progress = buildProgress(xp, killXP);

  return progress.total - xp - Math.round(progress.intoLevel / 10);
}
