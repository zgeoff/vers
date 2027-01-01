import type { ContentDocument } from '@vers/rules';
import { resolveEffectStats } from '@vers/rules/tools';
import type { StatName } from '@vers/stats';
import type { WorkshopBuild } from '@vers/workshop-contract';
import { checkWorn } from './check-worn';
import { createInputError } from './create-input-error';
import type { FightBuild } from './types';

const stats = resolveEffectStats();

export function checkBuild(
  content: ContentDocument,
  build: WorkshopBuild,
  field = 'build',
): FightBuild {
  const lines = build.lines.map((line, index) => {
    const stat = line.stat;

    if (!isStatName(stat)) {
      const known = ['fight/life', 'fight/damage', ...stats].join(', ');

      throw createInputError([
        { path: [field, 'lines', index, 'stat'], message: `Use a registered stat: ${known}` },
      ]);
    }

    return { stat, amount: line.amount };
  });

  const { skills, ...rest } = build;
  const worn = checkWorn(content, build.worn, field);

  return skills ? { ...rest, worn, lines, skills } : { ...rest, worn, lines };
}

function isStatName(name: string): name is StatName {
  return name === 'fight/life' || name === 'fight/damage' || stats.includes(name);
}
