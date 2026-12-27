import type { Build } from '@vers/fight';
import type { ContentDocument } from '@vers/rules';
import { buildProgress } from './build-progress';

export function pickBuild(_content: ContentDocument, xp: number): Build {
  const level = buildProgress(xp).level;

  return {
    level,
    lines: [{ stat: 'fight/life', amount: 200_000 + (level - 1) * 20_000 }],
    skills: [{ id: 'weapon', damageMilli: 15_000, attackMs: 1250 }],
  };
}
