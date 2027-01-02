import { hashCanonical } from '@vers/canonical-json';
import type { Name } from '@vers/ledger-contract';
import { buildCraftRoll, buildRollStream } from '@vers/rolls';
import { collectCraftAffixes } from './collect-craft-affixes';
import { pickAffix } from './pick-affix';
import type { Item, ItemContent } from './types';

interface CraftItemInput {
  readonly item: Item;
  readonly craft: Name;
  readonly content: ItemContent;
  readonly craftKey: Uint8Array;
}

export function craftItem(input: CraftItemInput): Item | null {
  const item = input.item;
  const pool = collectCraftAffixes(item, input.craft, input.content);

  if (pool.length === 0) {
    return null;
  }

  const rolls = buildRollStream(buildCraftRoll(input.craftKey, input.craft));
  const madeFrom = [item.id];

  return {
    ...item,
    id: hashCanonical('crafted-item', { madeFrom }),
    affixes: [...item.affixes, pickAffix(pool, rolls)],
    madeFrom,
  };
}
