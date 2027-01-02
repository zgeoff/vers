import { hashCanonical } from '@vers/canonical-json';
import type { ItemContent } from './types';

export function hashItemContent(content: ItemContent): string {
  return hashCanonical('item-content', {
    ...content,
    rarities: content.rarities.map((rarity) => ({ ...rarity })),
    bases: content.bases.map((base) => ({
      ...base,
      lines: base.lines.map((line) => ({ ...line })),
    })),
    affixes: content.affixes.map((affix) => ({ ...affix, line: { ...affix.line } })),
    crafts: content.crafts.map((craft) => ({
      ...craft,
      price: craft.price.map((count) => ({ ...count })),
      change: { ...craft.change },
    })),
  });
}
