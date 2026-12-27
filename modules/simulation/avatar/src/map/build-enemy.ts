import type { EnemySetup } from '@vers/fight';
import type { ContentDocument } from '../types';

export function buildEnemy(
  enemy: ContentDocument['encounter']['archetypes'][number],
  multiplier: number,
): EnemySetup {
  return {
    kind: enemy.id,
    level: enemy.baseLevel,
    xp: Math.round(enemy.baseXP * multiplier),
    lines: [
      { stat: 'fight/life', amount: Math.round(enemy.baseLife * multiplier) * 1000 },
      ...enemy.lines,
    ],
    skills: enemy.skills.map((skill) => ({
      id: skill.id,
      attackMs: skill.attackMs,
      damageMilli: Math.round(skill.damageMilli * multiplier),
    })),
  };
}
