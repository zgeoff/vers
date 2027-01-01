import type { EnemySetup } from '@vers/fight';
import type { ContentDocument } from '../types';

// The enemy at a difficulty, where 1 gives the numbers that the content names.
export function buildEnemy(
  enemy: ContentDocument['encounter']['archetypes'][number],
  difficulty: number,
  growthPercent: number,
): EnemySetup {
  const percent = 100 + (difficulty - 1) * growthPercent;
  const scale = (value: number) => Math.round((value * percent) / 100);

  return {
    kind: enemy.id,
    level: enemy.baseLevel,
    xp: scale(enemy.baseXP),
    lines: [{ stat: 'fight/life', amount: scale(enemy.baseLife) * 1000 }, ...enemy.lines],
    skills: enemy.skills.map((skill) => ({
      id: skill.id,
      attackMs: skill.attackMs,
      leastMilli: scale(skill.leastMilli),
      mostMilli: scale(skill.mostMilli),
    })),
  };
}
