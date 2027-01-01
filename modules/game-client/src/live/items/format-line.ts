import { formatAmount } from './format-amount';
import type { ContentWords, ItemLine } from './types';

export function formatLine(line: ItemLine, stats: ContentWords['stats']): string {
  const stat = stats.find((known) => known.stat === line.stat);
  const sign = line.amount < 0 ? '-' : '+';

  return `${sign}${formatAmount(line.amount, stat?.unit ?? 'points')} ${stat?.title ?? line.stat}`;
}
