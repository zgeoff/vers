import { createEncounter } from './encounters/create-encounter';
import { createLoop } from './internal/create-loop';
import type { Work } from './internal/types';
import type { FightEffect, Stage, StageInput, StageOptions } from './types';

export function createFight(
  effects: ReadonlyArray<FightEffect>,
  input: StageInput,
  options: StageOptions = {},
): { stage: Stage; work: Work } {
  const names = new Set<string>();

  for (const avatar of input.avatars) {
    for (const line of avatar.build.lines) {
      names.add(line.stat);
    }
  }

  for (const enemy of createEncounter(input.encounter, input.maximumMs).enemies) {
    for (const line of enemy.lines) {
      names.add(line.stat);
    }
  }

  const active = effects.filter((effect) => effect.stats.some((name) => names.has(name)));

  return createLoop(active, input, options);
}
