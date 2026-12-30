import type { ItemID, Name } from '@vers/ledger-contract';
import type { RollStream } from '@vers/rolls';
import type { Affix, Item, ItemContent } from './types';

interface RollItemInput {
  readonly id: ItemID;
  readonly base: Name;
  readonly content: ItemContent;
  readonly rolls: RollStream;
}

export function rollItem(input: RollItemInput): Item {
  const definition = input.content.bases.find((candidate) => candidate.name === input.base);

  if (!definition) {
    throw new TypeError('Missing item base');
  }

  const choices = input.content.affixes.filter((affix) => affix.fits.includes(definition.class));

  choices.sort((left, right) => (left.name < right.name ? -1 : 1));

  const slots = input.rolls.rollRange(0, definition.slots);
  const affixes: Array<Affix> = [];

  while (affixes.length < slots && choices.length > 0) {
    const [choice] = choices.splice(input.rolls.rollRange(0, choices.length - 1), 1);

    if (!choice) {
      throw new RangeError('Invalid affix roll');
    }

    const roll = input.rolls.rollRange(0, 999);
    const least = choice.line.least;
    const amount = least + Math.floor((2 * roll * (choice.line.most - least) + 999) / 1998);

    affixes.push({ affix: choice.name, roll, line: { stat: choice.line.stat, amount } });
  }

  return {
    id: input.id,
    base: input.base,
    class: definition.class,
    baseLines: definition.lines.map((line) => ({ stat: line.stat, amount: line.amount })),
    affixes,
    madeFrom: [],
  };
}
