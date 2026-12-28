import { submitWithYes } from '@vers/feature';
import type { CallingAvatar, PayAnswer } from '@vers/feature';
import type { FeatureLedger } from '@vers/ledger';
import type { Ask, Consent, Party } from '@vers/ledger-contract';
import type { AvatarID, ItemID } from '@vers/names';
import { z } from 'zod';

const rowSchema = z.object({ price: z.number().int().positive() });

type Player = CallingAvatar<z.infer<typeof rowSchema>>;

interface ListInput {
  afterID: ItemID | null;
}

interface SaleInput {
  itemID: ItemID;
  yes: Consent | null;
}

export function createShopCalls(ledger: FeatureLedger) {
  const prices = new Map([
    ['body-armour', 15],
    ['sword', 20],
  ]);

  const listOffers = async (player: Player, input: ListInput) => {
    const gear = await player.goods.listGear(input.afterID);

    const offers = gear.flatMap((row) => {
      const item = row.item;
      const price = prices.get(item.class);

      if (row.kind !== 'free' || price === undefined) {
        return [];
      }

      return [
        { itemID: item.id, base: item.base, price: player.rows.read(item.id)?.price ?? price },
      ];
    });

    return { offers, nextID: gear.length === 500 ? (gear.at(-1)?.item.id ?? null) : null };
  };

  const sell = async (
    player: Player,
    input: SaleInput,
  ): Promise<PayAnswer | { kind: 'not-wanted' }> => {
    const itemID = input.itemID;
    const yes = input.yes;

    const completion = await player.readCompletion(itemID);

    if (completion.kind === 'completed') {
      return completion.receipt;
    }

    if (completion.kind !== 'absent') {
      return completion;
    }

    const saved = player.rows.read(itemID);

    if (yes === null && saved !== null) {
      const ask = buildSale(player.avatarID, itemID, saved.price);

      const answer = await ledger.submit({ ...ask, consents: [] });

      if (answer.kind !== 'refused' || answer.why !== 'no-consent') {
        return answer;
      }

      return { kind: 'needs-yes', ask };
    }

    if (yes === null) {
      const [item] = await ledger.readItems([itemID]);

      const price = item && prices.get(item.class);

      if (price === undefined) {
        return { kind: 'not-wanted' };
      }

      player.rows.update(itemID, (current) => current ?? { price });
    }

    const shown = player.rows.read(itemID);

    if (shown === null) {
      return { kind: 'not-wanted' };
    }

    return submitWithYes(ledger, buildSale(player.avatarID, itemID, shown.price), yes);
  };

  return {
    prices,
    listOffers,
    sell,
    rowSchema,
    faucetPerDay: [{ name: 'gold', amount: 1_000_000 }],
  };
}

function buildSale(avatarID: AvatarID, itemID: ItemID, price: number): Ask {
  const player: Party = { kind: 'avatar', avatarID };

  return {
    key: itemID,
    moves: [
      { kind: 'burn', from: player, goods: { items: [itemID], counts: [] } },
      {
        kind: 'give',
        from: { kind: 'faucet', reason: `bought ${itemID}` },
        to: player,
        goods: { items: [], counts: [{ name: 'gold', amount: price }] },
      },
    ],
  };
}
