import { hashCanonical } from '@vers/canonical-json';
import type { Name } from '@vers/ledger-contract';
import { buildCraftRoll, buildRollStream } from '@vers/rolls';
import { pickAffix } from './pick-affix';
import type { Item, ItemContent } from './types';

interface CraftItemInput {
  readonly item: Item;
  readonly craft: Name;
  readonly content: ItemContent;
  readonly craftKey: Uint8Array;
}

// null when the craft doesn't exist or doesn't fit
export function craftItem(input: CraftItemInput): Item | null {
  const item = input.item;
  const content = input.content;
  const craft = content.crafts.find((candidate) => candidate.name === input.craft);
  const base = content.bases.find((candidate) => candidate.name === item.base);

  if (!craft?.fits.includes(item.class) || !base || item.affixes.length >= base.slots) {
    return null;
  }

  const filled = new Set(item.affixes.map((entry) => entry.affix));

  const groups = new Set(
    content.affixes.filter((affix) => filled.has(affix.name)).map((affix) => affix.group),
  );

  const pool = content.affixes.filter(
    (affix) =>
      craft.change.affixes.includes(affix.name) &&
      affix.fits.includes(item.class) &&
      !groups.has(affix.group),
  );

  if (pool.length === 0) {
    return null;
  }

  const rolls = buildRollStream(buildCraftRoll(input.craftKey, craft.name));
  const madeFrom = [item.id];

  return {
    ...item,
    id: hashCanonical('crafted-item', { madeFrom }),
    affixes: [...item.affixes, pickAffix(pool, rolls).affix],
    madeFrom,
  };
}
