import type { CraftLine } from '@vers/ledger-contract';
import { formatAmount } from './format-amount';
import { formatLine } from './format-line';
import type { ContentWords } from './types';

// a line that a craft may add, such as "50%: Keen, +2 to +4 damage"
export function formatCraftLine(line: CraftLine, stats: ContentWords['stats']): string {
  const unit = stats.find((known) => known.stat === line.stat)?.unit ?? 'points';
  const least = `${line.least < 0 ? '-' : '+'}${formatAmount(line.least, unit)}`;
  const most = formatLine({ stat: line.stat, amount: line.most }, stats);
  const chance = formatAmount(line.chance, 'chance');

  return `${chance}: ${line.title}, ${least} to ${most}`;
}
