import type { StatLine } from '@vers/stats';
import type { Item } from './types';

export function readItemLines(item: Item): ReadonlyArray<StatLine> {
  const lines = item.baseLines.map((line) => ({ ...line }));

  for (const affix of item.affixes) {
    lines.push({ ...affix.line });
  }

  return lines;
}
