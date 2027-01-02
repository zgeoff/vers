import { formatAmount } from '../live/items/format-amount';
import { formatLine } from '../live/items/format-line';
import type { ContentWords } from '../live/items/types';
import type { PossibleLine } from './types';

// a line that a craft may add, such as "50%: Keen, +2 to +4 damage"
export function formatPossibleLine(line: PossibleLine, stats: ContentWords['stats']): string {
  const unit = stats.find((known) => known.stat === line.stat)?.unit ?? 'points';
  const least = `${line.least < 0 ? '-' : '+'}${formatAmount(line.least, unit)}`;
  const most = formatLine({ stat: line.stat, amount: line.most }, stats);
  const chance = formatAmount(line.chance, 'chance');

  return `${chance}: ${line.title}, ${least} to ${most}`;
}
