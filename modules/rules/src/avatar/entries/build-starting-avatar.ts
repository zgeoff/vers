import { pickBuild } from '../pick-build';
import type { BuildChoices, ContentDocument } from '../types';

export function buildStartingAvatar(content: ContentDocument, xp: number, choices?: BuildChoices) {
  const bare = { lines: { weapon: null, 'body-armour': null }, skillID: null };
  const build = pickBuild(content, xp, choices ?? bare);

  const life = build.lines.reduce(
    (total, line) => (line.stat === 'fight/life' ? total + line.amount : total),
    0,
  );

  return { build, condition: { lifeMilli: Math.max(1000, life) } };
}
