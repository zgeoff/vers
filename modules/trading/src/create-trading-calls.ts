import { submitWithYes } from '@vers/feature';
import type { DueAvatar, FeatureDeps } from '@vers/feature';
import type { Ask, AvatarID, Consent, ItemID } from '@vers/ledger-contract';
import { match } from 'ts-pattern';
import { releaseListing } from './release-listing';
import type { Listing, Player, Row, Rows } from './types';
import { writeEnd } from './write-end';

const LISTED_MS = 24 * 3_600_000;
const PAGE = 500;

interface PutUpInput {
  readonly itemID: ItemID;
  readonly price: number;
  readonly yes: Consent | null;
}

interface BuyInput {
  readonly listingID: string;
  readonly yes: Consent | null;
}

interface BrowseInput {
  readonly afterID: string | null;
}

interface TakeBackInput {
  readonly listingID: string;
}

export function createTradingCalls(deps: FeatureDeps) {
  const ledger = deps.ledger;
  const now = deps.clock.now;

  const readItems = async (itemIDs: ReadonlyArray<ItemID>) => {
    const items = itemIDs.length === 0 ? [] : await ledger.readItems(itemIDs);

    return new Map(items.map((item) => [item.id, item]));
  };

  const browse = async (player: Player, input: BrowseInput) => {
    const holds = await ledger.listHolds(input.afterID);

    const open = holds.flatMap((hold) => {
      const row = readListing(player.shared, hold.holdID);

      // a restored game empties the terms of each hold, which then sells nothing
      return row && canBuy(row, now()) && row.sellerID !== player.avatarID && hold.terms.length > 0
        ? [{ ...row, listingID: hold.holdID }]
        : [];
    });

    const items = await readItems(open.map((row) => row.itemID));

    const offers = open.flatMap((row) => {
      const item = items.get(row.itemID);

      return item
        ? [{ listingID: row.listingID, item, price: row.price, endsAtMs: row.endsAtMs }]
        : [];
    });

    return { offers, nextID: holds.length === PAGE ? (holds.at(-1)?.holdID ?? null) : null };
  };

  const readMine = async (player: Player) => {
    const shared = player.shared;
    const prefix = `${player.avatarID}/`;
    const listed = listOwn(shared, prefix);

    if (listed.length === 0) {
      return { listings: [] };
    }

    const holds = await ledger.listHolds(prefix);

    const held = new Map(holds.map((hold) => [hold.holdID, hold]));

    for (const row of listed) {
      if (row.kind === 'open') {
        await settleListing(shared, row.listingID, held.get(row.listingID)?.terms.length ?? null);
      }
    }

    // a listing with no hold is one that the game refused, or hasn't answered for yet
    const shown = listOwn(shared, prefix).filter(
      (row) => row.kind !== 'open' || held.has(row.listingID),
    );

    const items = await readItems(shown.map((row) => row.itemID));

    return {
      listings: shown.flatMap((row) => {
        const item = items.get(row.itemID);

        return item
          ? [
              {
                listingID: row.listingID,
                item,
                price: row.price,
                endsAtMs: row.endsAtMs,
                state: row.kind,
              },
            ]
          : [];
      }),
    };
  };

  // Writes the end of an open listing that the last call didn't get to write. `terms` is null when
  // the game has no open hold for it.
  const settleListing = async (shared: Rows, listingID: string, terms: number | null) => {
    if (terms === null && (await ledger.readHold(listingID)) === null) {
      return;
    }

    if (terms === null || terms === 0) {
      await endListing(shared, listingID, 'closed');
    }
  };

  const endListing = async (shared: Rows, listingID: string, kind: 'closed' | 'ran-out') => {
    const ended = await releaseListing(ledger, listingID);

    if (ended === 'done') {
      writeEnd(shared, listingID, kind, now());
    }

    // a buyer was first
    if (ended === 'hold-ended') {
      writeEnd(shared, listingID, 'sold', now());
    }

    return ended;
  };

  const putUp = async (player: Player, input: PutUpInput) => {
    const itemID = input.itemID;
    const price = input.price;

    const account = await player.goods.readAccount();

    if (account.economy !== 'trade') {
      return { kind: 'cannot-trade' as const };
    }

    const draft = player.rows.read(itemID);
    const asked = draft?.kind === 'draft' && draft.price === price ? draft.listingID : null;
    const earlier = asked === null ? null : await player.readCompletion(asked);

    if (earlier?.kind === 'unknown') {
      return earlier;
    }

    if (
      asked !== null &&
      earlier?.kind === 'completed' &&
      readListing(player.shared, asked)?.kind === 'open'
    ) {
      return earlier.receipt;
    }

    const listingID =
      asked !== null && earlier?.kind === 'absent'
        ? asked
        : `${player.avatarID}/${itemID}/${now()}`;

    if (listingID !== asked) {
      player.rows.update(itemID, () => ({ kind: 'draft', listingID, price }));
    }

    const ask: Ask = {
      key: listingID,
      moves: [
        {
          kind: 'hold',
          holdID: listingID,
          owner: { kind: 'avatar', avatarID: player.avatarID },
          itemID,
          terms: [{ kind: 'sell', to: 'anyone', for: { name: 'gold', amount: price } }],
        },
      ],
    };

    if (input.yes !== null) {
      const endsAtMs = now() + LISTED_MS;

      // saved before the hold, so each hold has a time at which it ends. A refused one never shows
      player.shared.update(
        listingID,
        () => ({ kind: 'open', sellerID: player.avatarID, itemID, price, endsAtMs }),
        { dueAtMs: endsAtMs },
      );
    }

    return submitWithYes(ledger, ask, input.yes);
  };

  const buy = async (player: Player, input: BuyInput) => {
    const listingID = input.listingID;
    const key = `${listingID}/${player.avatarID}`;

    const earlier = await player.readCompletion(key);

    if (earlier.kind === 'unknown') {
      return earlier;
    }

    if (earlier.kind === 'completed') {
      writeEnd(player.shared, listingID, 'sold', now());

      return earlier.receipt;
    }

    const row = readListing(player.shared, listingID);

    if (!row || !canBuy(row, now())) {
      return { kind: 'gone' as const };
    }

    const ask = buildPurchase(key, listingID, row, player.avatarID);

    const answer = await submitWithYes(ledger, ask, input.yes);

    if (answer.kind === 'done') {
      writeEnd(player.shared, listingID, 'sold', now());
    }

    return answer.kind === 'refused' && isGone(answer.why) ? { kind: 'gone' as const } : answer;
  };

  const takeBack = async (player: Player, input: TakeBackInput) => {
    const listingID = input.listingID;
    const row = readListing(player.shared, listingID);

    if (row?.kind !== 'open' || row.sellerID !== player.avatarID) {
      return { kind: 'gone' as const };
    }

    const ended = await releaseListing(ledger, listingID);

    return match(ended)
      .with('done', () => {
        player.shared.update(listingID, () => null);

        return { kind: 'done' as const };
      })
      .with('hold-ended', () => {
        writeEnd(player.shared, listingID, 'sold', now());

        return { kind: 'gone' as const };
      })
      .with('no-such-hold', () => ({ kind: 'gone' as const }))
      .with('unknown', () => ({ kind: 'unknown' as const }))
      .exhaustive();
  };

  const onDue = async (listingID: string, row: Row, owner: DueAvatar<Row>) => {
    const ended =
      row.kind === 'open' ? await endListing(owner.rows, listingID, 'ran-out') : 'no-such-hold';

    // the game never held it, or its seller has had a week to read how it ended
    if (ended === 'no-such-hold') {
      owner.rows.update(listingID, () => null);
    }
  };

  return { browse, readMine, putUp, buy, takeBack, onDue };
}

function readListing(shared: Rows, listingID: string): Listing | null {
  const row = shared.read(listingID);

  return row === null || row.kind === 'draft' ? null : row;
}

// the loop that ends a listing can be late, so each purchase looks at the time itself
function canBuy(row: Listing, nowMs: number): boolean {
  return row.kind === 'open' && row.endsAtMs > nowMs;
}

function listOwn(shared: Rows, prefix: string) {
  return shared
    .list(prefix)
    .flatMap((entry) =>
      entry.id.startsWith(prefix) && entry.row.kind !== 'draft'
        ? [{ ...entry.row, listingID: entry.id }]
        : [],
    );
}

function buildPurchase(key: string, listingID: string, row: Listing, buyerID: AvatarID): Ask {
  return {
    key,
    moves: [
      {
        kind: 'sell',
        holdID: listingID,
        itemID: row.itemID,
        to: buyerID,
        price: { name: 'gold', amount: row.price },
      },
    ],
  };
}

function isGone(why: string): boolean {
  return why === 'hold-ended' || why === 'no-such-hold' || why === 'terms-differ';
}
