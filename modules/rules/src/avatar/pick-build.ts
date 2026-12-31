import type { Build } from '@vers/fight';
import { buildProgress } from './build-progress';
import { SLOTS } from './constants';
import type { BuildChoices, ContentDocument } from './types';

export function pickBuild(content: ContentDocument, xp: number, choices: BuildChoices): Build {
  const level = buildProgress(xp).level;
  const gear = content.gear;
  const skills = gear.skills;

  // content can drop a skill that an avatar chose under an older version
  const skill = skills.find((candidate) => candidate.id === choices.skillID) ?? skills[0];
  const worn = { ...choices.lines, weapon: choices.lines.weapon ?? gear.startingWeapon };
  const lines = SLOTS.flatMap((slot) => worn[slot] ?? []);

  return {
    level,
    lines: [
      { stat: 'fight/life', amount: 200_000 + (level - 1) * 20_000 },
      ...lines.map((line) => ({ stat: line.stat, amount: line.amount })),
    ],
    skills: [{ id: skill.id, damageMilli: skill.damageMilli, attackMs: skill.attackMs }],
  };
}
