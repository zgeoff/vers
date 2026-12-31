import type { Estimate, Figures } from '@vers/workshop-contract';
import { figures } from './constants';
import type { Figure } from './types';

export interface Series extends Figure {
  // one for each answer, in the answers' own order
  readonly estimates: ReadonlyArray<Estimate>;
}

// Each figure across several answers, with one for each source of damage that any of them has. The
// keys are the names that a comparison gives its changes.
export function collectSeries(answers: ReadonlyArray<Figures>): Array<Series> {
  const damage = answers.map(
    (answer) =>
      new Map(
        answer.damagePerFight.map((line) => [JSON.stringify([line.by, line.from]), line] as const),
      ),
  );

  const sources = new Map(damage.flatMap((lines) => [...lines]));

  return [
    ...figures.map((figure) => ({
      key: figure.key,
      label: figure.label,
      unit: figure.unit,
      digits: figure.digits,
      estimates: answers.map((answer) => answer[figure.key]),
    })),
    ...Array.from(sources, ([source, line]) => ({
      key: `damagePerFight${source}`,
      label: `Damage a fight: ${line.by}, ${line.from}`,
      unit: '',
      digits: 1,
      estimates: damage.map(
        (lines) => lines.get(source)?.points ?? { value: null, reason: 'No such damage' },
      ),
    })),
  ];
}
