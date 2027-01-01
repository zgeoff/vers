import type { Build } from '@vers/fight';
import { buildProgress } from './build-progress';
import type { BuildChoices, ContentDocument } from './types';

export function pickBuild(content: ContentDocument, xp: number, choices: BuildChoices): Build {
  const level = buildProgress(xp).level;
  const gear = content.gear;
  const skills = gear.skills;

  // content can drop a skill that an avatar chose under an older version
  const skill = skills.find((candidate) => candidate.id === choices.skillID) ?? skills[0];
  const lines = gear.slots.flatMap((slot) => choices.lines.get(slot.id) ?? slot.emptyLines);

  return {
    level,
    lines: [
      { stat: 'fight/life', amount: 200_000 + (level - 1) * 20_000 },
      ...lines.map((line) => ({ stat: line.stat, amount: line.amount })),
    ],
    skills: [{ id: skill.id, damageMilli: skill.damageMilli, attackMs: skill.attackMs }],
  };
}
