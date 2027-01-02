import type { ItemWords } from '../../items';
import { formatLine } from './format-line';
import { pickTitle } from './pick-title';
import type { ContentWords, OwnedRow } from './types';

// an item by its rarity and base, with what the base adds and then each affix
export function buildItemWords(item: OwnedRow['item'], words: ContentWords): ItemWords {
  const titles = words.titles;
  const rarity = pickTitle(titles, 'rarity', item.rarity);

  return {
    id: item.id,
    name: `${rarity} ${pickTitle(titles, 'base', item.base)}`,
    lines: [
      ...item.baseLines.map((line, index) => ({
        id: `base ${index}`,
        text: formatLine(line, words.stats),
      })),
      ...item.affixes.map((affix) => ({
        id: affix.affix,
        text: `${pickTitle(titles, 'affix', affix.affix)}: ${formatLine(affix.line, words.stats)}`,
      })),
    ],
  };
}
