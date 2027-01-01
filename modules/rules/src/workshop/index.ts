import type { Build, FightMoment } from '@vers/fight';
import { buildStartingAvatar, createCore, pickLevel } from '../avatar/index';
import { resolveThreshold } from '../avatar/resolve-threshold';
import { createStage } from '../create-stage';
import { runSample } from '../run-fight-sample';
import type { FightSample, FightSampleInput } from '../types';

export { runFightSample as buildFightSample, hasPlayableEnemies } from '../run-fight-sample';

interface WorkshopBuild {
  readonly level: number;
  readonly intoLevelPercent?: number | undefined;
  readonly lines?: Build['lines'] | undefined;
  readonly skills?: Build['skills'] | undefined;
}

type WorkshopInput = Omit<FightSampleInput, 'difficulty'> & { readonly difficulty: number };

export function runWorkshopSample(
  input: WorkshopInput,
  build: WorkshopBuild,
  onMoment?: (moment: FightMoment) => void,
): FightSample {
  const rules = { createCore, pickLevel };
  const start = resolveThreshold(build.level, rules);
  const next = resolveThreshold(build.level + 1, rules);

  if (
    start === undefined ||
    !Number.isInteger(input.difficulty) ||
    input.difficulty < 1 ||
    input.difficulty > 100
  ) {
    return { kind: 'refused', reason: 'malformed' };
  }

  const xp = start + Math.floor((((next ?? start) - start) * (build.intoLevelPercent ?? 50)) / 100);
  const starter = buildStartingAvatar(input.content, xp);
  const lines = build.lines ?? [];

  const lifeMilli = lines.reduce(
    (life, line) => (line.stat === 'fight/life' ? life + line.amount : life),
    starter.condition.lifeMilli,
  );

  if (lifeMilli < 1000) {
    return { kind: 'refused', reason: 'malformed' };
  }

  return runSample(input, xp, {
    avatar: {
      build: {
        level: build.level,
        lines: [...starter.build.lines, ...lines],
        skills: build.skills ?? starter.build.skills,
      },
      condition: { lifeMilli },
    },
    onMoment,
    start: startWorkshopStage,
  });
}

function startWorkshopStage(...args: Parameters<typeof createStage>) {
  // The engine validates custom skill numbers and stat totals at construction.
  // Errors from playing the fight or calling its listener still propagate.
  try {
    return createStage(...args);
  } catch {
    return null;
  }
}
