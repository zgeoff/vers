import type { Count, Goods, Move, Party } from '@vers/ledger-contract';
import { match } from 'ts-pattern';
import type { ItemWords } from '../../items';
import { buildItemWords } from '../../live/items/build-item-words';
import { formatCraftLine } from '../../live/items/format-craft-line';
import { pickTitle } from '../../live/items/pick-title';
import type { ContentWords, OwnedRow } from '../../live/items/types';
import type { NamedGoods } from './types';

interface AskInput {
  readonly moves: ReadonlyArray<Move>;

  // the avatar that the player agrees for
  readonly avatarID: string;

  // the feature that asks, which names its own holds
  readonly feature: string;

  // what the avatar owns, as the game last listed it
  readonly owned: ReadonlyArray<OwnedRow>;

  // what the game calls everything else in the moves, and what each craft may add
  readonly named: NamedGoods;
  readonly words: ContentWords;
}

interface AskWords {
  readonly leaves: ReadonlyArray<ItemWords>;
  readonly comes: ReadonlyArray<ItemWords>;

  // what the player agrees to beside that, one line of text each
  readonly others: ReadonlyArray<string>;
}

// What the ledger will do with the avatar's goods, by name. It reads the moves and the game's own
// answers, and no words from the feature, so the player agrees to what they sign.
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

  const nameAvatar = (avatarID: string) =>
    input.named.avatars.find((avatar) => avatar.avatarID === avatarID)?.name ?? 'Another player';

  return match(move)
    .with({ kind: 'burn' }, (burn) =>
      isMine(burn.from)
        ? { leaves: describeGoods(burn.goods, input) }
        : {
            others: [`${nameAvatar(burn.from.avatarID)} loses ${formatGoods(burn.goods, input)}.`],
          },
    )
    .with({ kind: 'give' }, (give) => {
      const goods = describeGoods(give.goods, input);
      const gets = `${nameAvatar(give.to.avatarID)} gets ${formatGoods(give.goods, input)}.`;

      if (give.from.kind === 'faucet') {
        return isMine(give.to) ? { comes: goods } : { others: [gets] };
      }

      if (isMine(give.from)) {
        return { leaves: goods, others: [gets] };
      }

      const gives = `${nameAvatar(give.from.avatarID)} gives ${formatGoods(give.goods, input)}.`;

      return isMine(give.to) ? { comes: goods, others: [gives] } : { others: [gives, gets] };
    })
    .with({ kind: 'sell' }, (sale) => {
      const price = [describeCount(sale.price, input)];
      const item = describeItem(sale.itemID, input);
      const seller = input.named.items.find((row) => row.item.id === sale.itemID)?.ownerName;
      const sells = `${seller ?? 'Another player'} sells ${item.name}.`;

      if (sale.to === input.avatarID) {
        return { leaves: price, comes: [item], others: [sells] };
      }

      const buys = `${nameAvatar(sale.to)} buys ${item.name}.`;

      return input.owned.some((row) => row.item.id === sale.itemID)
        ? { leaves: [item], comes: price, others: [buys] }
        : { others: [sells, buys] };
    })
    .with({ kind: 'hold' }, (hold) => {
      const prices = hold.terms.map((term) => {
        const price = describeCount(term.for, input).name;

        return term.to === 'anyone'
          ? `at ${price}`
          : `to ${term.to.map(nameAvatar).join(' or ')} at ${price}`;
      });

      const end = prices.length === 0 ? '' : `, for sale ${prices.join(' or ')}`;

      return { others: [`${nameItem(hold.itemID)} is set aside${end}.`] };
    })
    .with({ kind: 'craft' }, (craft) => {
      const title = pickTitle(input.words.titles, 'craft', craft.craft);
      const name = nameItem(craft.itemID);

      const adds =
        input.named.crafts.find(
          (known) =>
            known.itemID === craft.itemID &&
            known.craft === craft.craft &&
            known.revision === craft.revision,
        )?.adds ?? [];

      // the ledger refuses such a craft, and moves nothing
      if (adds.length === 0) {
        return { others: [`${title} can't add anything to ${name} now.`] };
      }

      return {
        others: [
          `${title} changes ${name} for good. It adds one of these lines:`,
          ...adds.map((line) => formatCraftLine(line, input.words.stats)),
        ],
      };
    })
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
  const row = [...input.owned, ...input.named.items].find((known) => known.item.id === itemID);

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
