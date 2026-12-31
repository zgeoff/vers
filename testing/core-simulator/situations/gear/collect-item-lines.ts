import type { OwnGoods } from '@vers/play/contract';

type Item = OwnGoods['gear'][number]['item'];

// what some worn items add to a build, in the order of their slots
export function collectItemLines(...items: ReadonlyArray<Item>) {
  return items.flatMap((item) => [item.baseLines, item.affixes.map((affix) => affix.line)].flat());
}
