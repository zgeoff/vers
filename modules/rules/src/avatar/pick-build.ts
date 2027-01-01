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
      ...content.avatar.lines.map((line) => ({
        stat: line.stat,
        amount: line.amount + (level - 1) * line.perLevel,
      })),
      ...lines.map((line) => ({ stat: line.stat, amount: line.amount })),
    ],
    skills: [
      {
        id: skill.id,
        leastMilli: skill.leastMilli,
        mostMilli: skill.mostMilli,
        attackMs: skill.attackMs,
      },
    ],
  };
}
