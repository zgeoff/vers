import { submitWithYes } from '@vers/feature';
import type { DueAvatar, FeatureDeps } from '@vers/feature';
import type { Ask, AvatarID, Consent, Hold, ItemID } from '@vers/ledger-contract';
import { match } from 'ts-pattern';
import { releaseListing } from './release-listing';
import type { Listing, Player, Row, Rows } from './types';
import { writeEnd } from './write-end';
import { readListedAtMs, writeListing } from './write-listing';

const PAGE = 500;
const DRAFT = 'draft';

// how long a seller can take to agree before the listing's day starts again
const DRAFT_MS = 10 * 60_000;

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

// The game's holds are the listings, and a row only notes when one ends and how it ended. So each
// call that meets a hold with no row, such as one whose answer was lost, writes the row.
export function createTradingCalls(deps: FeatureDeps) {
  const ledger = deps.ledger;
  const now = deps.clock.now;

  const readItems = async (itemIDs: ReadonlyArray<ItemID>) => {
    const items = itemIDs.length === 0 ? [] : await ledger.readItems(itemIDs);

    return new Map(items.map((item) => [item.id, item]));
  };

  const browse = async (player: Player, input: BrowseInput) => {
    const holds = await ledger.listHolds(input.afterID);

    for (const hold of holds) {
      writeListing(player.shared, hold);
    }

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

    const holds = await ledger.listHolds(prefix);

    const own = holds.filter((hold) => hold.holdID.startsWith(prefix));

    for (const hold of own) {
      if (hold.terms.length === 0) {
        await endListing(shared, hold.holdID, 'closed');
      } else {
        writeListing(shared, hold);
      }
    }

    const held = new Set(own.map((hold) => hold.holdID));

    for (const row of listOwn(shared, prefix)) {
      if (row.kind === 'open' && !held.has(row.listingID)) {
        await settleListing(shared, row.listingID);
      }
    }

    const listed = listOwn(shared, prefix);

    // what the seller can still take back comes first, so a long history never hides it
    const shown = [
      ...listed.filter((row) => row.kind === 'open'),
      ...listed.filter((row) => row.kind !== 'open'),
    ].slice(0, PAGE);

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

  // Writes the end of a listing that the last call didn't get to write. The list of holds can be
  // older than the listing, so this reads its hold again.
  const settleListing = async (shared: Rows, listingID: string) => {
    const hold = await ledger.readHold(listingID);

    if (!hold) {
      shared.update(listingID, () => null);
    } else if (hold.endedAtMs !== null) {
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

    const draft = player.rows.read(DRAFT);

    const asked =
      draft?.kind === 'draft' && draft.itemID === itemID && draft.price === price
        ? draft.listingID
        : null;

    const earlier = asked === null ? null : await player.readCompletion(asked);

    if (earlier?.kind === 'unknown') {
      return earlier;
    }

    if (asked !== null && earlier?.kind === 'completed') {
      const hold = await ledger.readHold(asked);

      if (hold?.endedAtMs === null) {
        writeListing(player.shared, hold);

        return earlier.receipt;
      }
    }

    const listingID =
      asked !== null && earlier?.kind === 'absent' && now() - readListedAtMs(asked) < DRAFT_MS
        ? asked
        : `${player.avatarID}/${itemID}/${now()}`;

    if (listingID !== asked) {
      player.rows.update(DRAFT, () => ({ kind: 'draft', listingID, itemID, price }));
    }

    const hold: Pick<Hold, 'holdID' | 'itemID' | 'owner' | 'terms'> = {
      holdID: listingID,
      owner: { kind: 'avatar', avatarID: player.avatarID },
      itemID,
      terms: [{ kind: 'sell', to: 'anyone', for: { name: 'gold', amount: price } }],
    };

    const ask: Ask = { key: listingID, moves: [{ kind: 'hold', ...hold }] };

    const answer = await submitWithYes(ledger, ask, input.yes);

    if (answer.kind === 'done') {
      writeListing(player.shared, hold);
    }

    return answer;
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

    if (row?.sellerID !== player.avatarID) {
      return { kind: 'gone' as const };
    }

    // the answer to an earlier try was lost
    if (row.kind === 'closed') {
      return { kind: 'done' as const };
    }

    if (row.kind !== 'open') {
      return { kind: 'gone' as const };
    }

    const ended = await endListing(player.shared, listingID, 'closed');

    return match(ended)
      .with('done', () => ({ kind: 'done' as const }))
      .with('hold-ended', 'no-such-hold', () => ({ kind: 'gone' as const }))
      .with('unknown', () => ({ kind: 'unknown' as const }))
      .exhaustive();
  };

  const onDue = async (listingID: string, row: Row, owner: DueAvatar<Row>) => {
    // its seller has had a week to read how it ended
    if (row.kind !== 'open') {
      owner.rows.update(listingID, () => null);

      return;
    }

    const ended = await endListing(owner.rows, listingID, 'ran-out');

    match(ended)
      .with('done', 'hold-ended', () => {})
      .with('no-such-hold', () => {
        owner.rows.update(listingID, () => null);
      })
      .with('unknown', () => {
        throw new Error(`The game gave no answer about the end of ${listingID}`);
      })
      .exhaustive();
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
  const own: Array<Listing & { readonly listingID: string }> = [];
  let afterID: string | null = prefix;

  while (afterID !== null) {
    const page = shared.list(afterID);
    const last = page.at(-1)?.id;

    for (const entry of page) {
      if (entry.id.startsWith(prefix) && entry.row.kind !== 'draft') {
        own.push({ ...entry.row, listingID: entry.id });
      }
    }

    afterID = page.length === PAGE && last?.startsWith(prefix) === true ? last : null;
  }

  return own;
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
