import { pickBuild } from '../pick-build';
import type { ContentDocument } from '../types';

export function buildStartingAvatar(content: ContentDocument, xp: number) {
  const build = pickBuild(content, xp);

  const life = build.lines.reduce(
    (total, line) => (line.stat === 'fight/life' ? total + line.amount : total),
    0,
  );

  return { build, condition: { lifeMilli: Math.max(1000, life) } };
}
