import { craftItem, hashItemContent } from '@vers/item';
import type { ItemContent } from '@vers/item';
import type { MakeCrafted } from '@vers/ledger';

type CraftInput = Parameters<MakeCrafted>[0];

// The player said yes to one recipe, so a publish since then changes the answer.
export function craftFromContent(
  content: ItemContent | null,
  input: CraftInput,
): ReturnType<MakeCrafted> {
  if (!content || hashItemContent(content) !== input.revision) {
    return { kind: 'changed' };
  }

  const item = craftItem({
    content,
    item: input.item,
    craft: input.craft,
    craftKey: input.craftKey,
  });

  return item ? { kind: 'made', item } : { kind: 'does-not-fit' };
}
