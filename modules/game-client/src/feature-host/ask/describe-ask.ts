import type { Count, Goods, Move, Party } from '@vers/ledger-contract';
import { match } from 'ts-pattern';
import type { ItemWords } from '../../items';
import { buildItemWords } from '../../live/items/build-item-words';
import { pickTitle } from '../../live/items/pick-title';
import type { ContentWords, OwnedRow } from '../../live/items/types';

interface AskInput {
  readonly moves: ReadonlyArray<Move>;

  // the avatar that the player agrees for
  readonly avatarID: string;

  // the feature that asks, which names its own holds
  readonly feature: string;

  // what the avatar owns, as the game last listed it
  readonly owned: ReadonlyArray<OwnedRow>;
  readonly words: ContentWords;
}

interface AskWords {
  readonly leaves: ReadonlyArray<ItemWords>;
  readonly comes: ReadonlyArray<ItemWords>;

  // what the player agrees to beside that, one sentence each
  readonly others: ReadonlyArray<string>;
}

// What the ledger will do with the avatar's goods, by name. It reads the moves alone, and no words
// from the feature, so the player agrees to what they sign.
export function describeAsk(input: AskInput): AskWords {
  const parts = input.moves.map((move) => describeMove(move, input));

  return {
    leaves: parts.flatMap((part) => part.leaves ?? []),
    comes: parts.flatMap((part) => part.comes ?? []),
    others: parts.flatMap((part) => part.others ?? []),
  };
}

function describeMove(move: Move, input: AskInput): Partial<AskWords> {
  const isMine = (party: Party) => party.avatarID === input.avatarID;
  const nameItem = (itemID: string) => describeItem(itemID, input).name;

  return match(move)
    .with({ kind: 'burn' }, (burn) =>
      isMine(burn.from)
        ? { leaves: describeGoods(burn.goods, input) }
        : { others: [`Another player loses ${formatGoods(burn.goods, input)}.`] },
    )
    .with({ kind: 'give' }, (give) => {
      const goods = describeGoods(give.goods, input);

      if (give.from.kind === 'avatar' && isMine(give.from)) {
        return { leaves: goods };
      }

      return isMine(give.to)
        ? { comes: goods }
        : { others: [`Another player gets ${formatGoods(give.goods, input)}.`] };
    })
    .with({ kind: 'sell' }, (sale) => {
      const price = [describeCount(sale.price, input)];
      const item = describeItem(sale.itemID, input);

      if (sale.to === input.avatarID) {
        return { leaves: price, comes: [item] };
      }

      return input.owned.some((row) => row.item.id === sale.itemID)
        ? { leaves: [item], comes: price }
        : { others: [`Another player buys ${item.name}.`] };
    })
    .with({ kind: 'hold' }, (hold) => {
      const prices = hold.terms.map((term) => describeCount(term.for, input).name);
      const end = prices.length === 0 ? '' : `, for sale at ${prices.join(' or ')}`;

      return { others: [`${nameItem(hold.itemID)} is set aside${end}.`] };
    })
    .with({ kind: 'craft' }, (craft) => ({
      others: [`${nameItem(craft.itemID)} is changed by ${craft.craft}.`],
    }))
    .with({ kind: 'release' }, (release) => {
      const row = input.owned.find(
        (owned) =>
          owned.kind === 'held' &&
          owned.feature === input.feature &&
          owned.holdID === release.holdID,
      );

      const name = row ? nameItem(row.item.id) : 'What was set aside';

      return { others: [`${name} is free again.`] };
    })
    .exhaustive();
}

function describeItem(itemID: string, input: AskInput): ItemWords {
  const row = input.owned.find((owned) => owned.item.id === itemID);

  // a move names an item by its ID alone, and nothing else here knows one that the avatar lacks
  return row
    ? buildItemWords(row.item, input.words)
    : { id: itemID, name: `An item with no name here (${itemID})`, lines: [] };
}

function describeGoods(goods: Goods, input: AskInput): ReadonlyArray<ItemWords> {
  return [
    ...goods.items.map((itemID) => describeItem(itemID, input)),
    ...goods.counts.map((count) => describeCount(count, input)),
  ];
}

function describeCount(count: Count, input: AskInput): ItemWords {
  const title = pickTitle(input.words.titles, 'counted', count.name);

  return { id: count.name, name: `${count.amount.toLocaleString('en')} ${title}`, lines: [] };
}

function formatGoods(goods: Goods, input: AskInput): string {
  return describeGoods(goods, input)
    .map((thing) => thing.name)
    .join(' and ');
}
