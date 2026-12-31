import type { ExplainAnswer } from '@vers/workshop-contract';
import { match } from 'ts-pattern';
import { formatFighter } from './format-fighter';

export function formatMoment(moment: ExplainAnswer['moments'][number]): string {
  return match(moment)
    .with({ kind: 'enemies-arrived' }, (entry) => `Group ${entry.group + 1} arrives`)
    .with({ kind: 'skill-used' }, (entry) => `${formatFighter(entry.by)} uses ${entry.skill}`)
    .with(
      { kind: 'hit-finished' },
      (entry) =>
        `${formatFighter(entry.hit.by)} hits ${formatFighter(entry.hit.to)} for ${entry.lost.points}, leaving ${entry.lost.left}`,
    )
    .with(
      { kind: 'hurt' },
      (entry) =>
        `${entry.effect} from ${formatFighter(entry.by)} hurts ${formatFighter(entry.to)} for ${entry.lost.points}, leaving ${entry.lost.left}`,
    )
    .with({ kind: 'died' }, (entry) => `${formatFighter(entry.who)} dies`)
    .exhaustive();
}
