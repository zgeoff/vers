import type { ItemID, Name } from '@vers/ledger-contract';
import type { RollStream } from '@vers/rolls';
import { pickWeighted } from '@vers/rolls';
import { rollAffixes } from './roll-affixes';
import type { Item, ItemContent } from './types';

interface RollItemInput {
  readonly id: ItemID;
  readonly base: Name;
  readonly content: ItemContent;
  readonly rolls: RollStream;
}

export function rollItem(input: RollItemInput): Item {
  const content = input.content;
  const base = content.bases.find((candidate) => candidate.name === input.base);

  if (!base) {
    throw new TypeError('Missing item base');
  }

  const rarity = pickWeighted(
    input.rolls,
    content.rarities.map((candidate) => ({ value: candidate, weight: candidate.weight })),
  );

  return {
    id: input.id,
    base: input.base,
    baseLines: base.lines.map((line) => ({ stat: line.stat, amount: line.amount })),
    class: base.class,
    rarity: rarity.name,
    slots: base.slots,
    affixes: rollAffixes(content, base, rarity, input.rolls),
    madeFrom: [],
  };
}
