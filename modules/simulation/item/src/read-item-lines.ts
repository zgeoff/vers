import type { StatLine } from '@vers/stats';
import type { Item, ItemContent } from './types';

export function readItemLines(item: Item, content: ItemContent): ReadonlyArray<StatLine> {
  const base = content.bases.find((candidate) => candidate.name === item.base);
  const lines = [...(base?.lines ?? [])];

  for (const affix of item.affixes) {
    const found = content.affixes.find((candidate) => candidate.name === affix.affix);

    if (found === undefined) {
      continue;
    }

    const line = found.line;

    lines.push({
      stat: line.stat,
      amount: line.least + Math.floor((2 * affix.roll * (line.most - line.least) + 999) / 1998),
    });
  }

  return lines;
}
