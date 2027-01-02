import { collectCraftLines, hashItemContent } from '@vers/item';
import type { Item, ItemContent } from '@vers/item';
import type { AskedCraft, NamedCraft } from './types';

// What each craft may add to its item under the live recipe, for the question before a yes. It
// leaves out a craft of an item that isn't among `items`.
export function collectNamedCrafts(
  crafts: ReadonlyArray<AskedCraft>,
  items: ReadonlyArray<Item>,
  content: ItemContent | null,
): ReadonlyArray<NamedCraft> {
  const live = content && { content, revision: hashItemContent(content) };

  return crafts.flatMap((craft) => {
    const item = items.find((candidate) => candidate.id === craft.itemID);

    if (!item) {
      return [];
    }

    const isLive = live !== null && live.revision === craft.revision;

    return [{ ...craft, adds: isLive ? collectCraftLines(item, craft.craft, live.content) : [] }];
  });
}
