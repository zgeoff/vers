import type { ShowAnswer } from '@vers/workshop-contract';
import type { Worn } from '../state';

// A draft may lack a slot, an item or an affix that was picked for the draft before it.
export function pickWorn(worn: Worn, shown: ShowAnswer): Worn {
  return Object.fromEntries(
    shown.slots.flatMap((slot) => {
      const picked = worn[slot.id];
      const item = slot.items.find((candidate) => candidate.name === picked?.base);

      if (!picked || !item) {
        return [];
      }

      const affixes = picked.affixes.filter((name) =>
        item.affixes.some((affix) => affix.name === name),
      );

      return [[slot.id, { base: item.name, affixes: affixes.slice(0, item.mostAffixes) }]];
    }),
  );
}
