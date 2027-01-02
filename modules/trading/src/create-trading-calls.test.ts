import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import type { AvatarRows, FeatureLedger } from '@vers/feature';
import type { Batch, Completion, Consent, LedgerAnswer } from '@vers/ledger-contract';
import { createTradingCalls } from './create-trading-calls';
import type { Player, Row } from './types';

type Done = Extract<LedgerAnswer, { kind: 'done' }>;

type Hold = NonNullable<Awaited<ReturnType<FeatureLedger['readHold']>>>;

// a market where ada has a blade to sell, and bo wants one
function setupTest() {
  const clock = { nowMs: 1000 };

  const item = {
    id: 'blade',
    base: 'iron',
    class: 'sword',
    rarity: 'common',
    slots: 2,
    affixes: [],
    baseLines: [],
    madeFrom: [],
  };

  const holds = new Map<string, Hold>();
  const receipts = new Map<string, Done>();

  const sent: Array<string> = [];

  // what the game answers in place of its own answer, once
  const replies: Array<LedgerAnswer> = [];

  const apply = (batch: Batch): LedgerAnswer => {
    const earlier = receipts.get(batch.key);
    const [move] = batch.moves;

    if (earlier) {
      return earlier;
    }

    if (move?.kind === 'hold') {
      holds.set(move.holdID, {
        economy: 'trade',
        holdID: move.holdID,
        owner: move.owner,
        itemID: move.itemID,
        terms: [...move.terms],
        endedAtMs: null,
      });
    }

    if (move?.kind === 'sell' || move?.kind === 'release') {
      const hold = holds.get(move.holdID);

      if (!hold) {
        return { kind: 'refused', why: 'no-such-hold' };
      }

      if (hold.endedAtMs !== null) {
        return { kind: 'refused', why: 'hold-ended' };
      }

      holds.set(move.holdID, { ...hold, endedAtMs: clock.nowMs });
    }

    const done: Done = { kind: 'done', moved: [] };

    receipts.set(batch.key, done);

    return done;
  };

  const ledger: FeatureLedger = {
    readItems: () => Promise.resolve([item]),
    readHold: (holdID) => Promise.resolve(holds.get(holdID) ?? null),
    listHolds: (afterID) => {
      const open = [...holds.values()].filter(
        (hold) => hold.endedAtMs === null && (afterID === null || hold.holdID > afterID),
      );

      return Promise.resolve(open);
    },
    submit: (batch) => {
      const answer = apply(batch);

      sent.push(batch.key);

      return Promise.resolve(replies.shift() ?? answer);
    },
  };

  // the rows of each avatar, and the shared ones, which have no avatar
  const stored = new Map<string, Map<string, Row>>();

  const openRows = (owner: string): AvatarRows<Row> => {
    const rows = stored.get(owner) ?? new Map<string, Row>();

    stored.set(owner, rows);

    return {
      read: (id) => rows.get(id) ?? null,
      list: (afterID) =>
        [...rows]
          .filter(([id]) => afterID === null || id > afterID)
          .map(([id, row]) => ({ id, row })),
      update: (id, change) => {
        const next = change(rows.get(id) ?? null);

        if (next) {
          rows.set(id, next);
        } else {
          rows.delete(id);
        }
      },
      updateAll: unbuilt,
    };
  };

  const shared = openRows('');

  const createPlayer = (avatarID: string, economy = 'trade'): Player => ({
    avatarID,
    rows: openRows(avatarID),
    shared,
    readCompletion: (key): Promise<Completion> => {
      const receipt = receipts.get(key);
      const completion: Completion = receipt ? { kind: 'completed', receipt } : { kind: 'absent' };

      return Promise.resolve(completion);
    },
    goods: {
      listGear: unbuilt,
      readAccount: () => Promise.resolve({ economy, counts: [], changeNumber: 1 }),
    },
  });

  const calls = createTradingCalls({ ledger, clock: { now: () => clock.nowMs } });
  const ada = createPlayer('ada');

  // the stub ledger takes any yes
  const yes: Consent = { by: 'anyone', untilMs: 1, signature: 'signed' };
  const putUp = () => calls.putUp(ada, { itemID: 'blade', price: 50, yes });

  // what the kit's loop does once the time of a row has come
  const endListing = async (listingID: string) => {
    const row = shared.read(listingID);

    if (row) {
      await calls.onDue(listingID, row, { avatarID: null, rows: shared });
    }
  };

  return {
    clock,
    item,
    holds,
    sent,
    replies,
    shared,
    calls,
    createPlayer,
    putUp,
    endListing,
    yes,
    ada,
    bo: createPlayer('bo'),
    listingID: 'ada/blade/1000',
  };
}

test('it asks the seller to agree to the price before it lists the item', async () => {
  const ctx = setupTest();

  const asked = await ctx.calls.putUp(ctx.ada, { itemID: 'blade', price: 50, yes: null });

  expect([asked, ctx.sent]).toStrictEqual([
    {
      kind: 'needs-yes',
      ask: {
        key: ctx.listingID,
        moves: [
          {
            kind: 'hold',
            holdID: ctx.listingID,
            owner: { kind: 'avatar', avatarID: 'ada' },
            itemID: 'blade',
            terms: [{ kind: 'sell', to: 'anyone', for: { name: 'gold', amount: 50 } }],
          },
        ],
      },
    },
    [],
  ]);
});

test('it offers a listed item to another player', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  const page = await ctx.calls.browse(ctx.bo, { afterID: null });

  expect(page).toStrictEqual({
    offers: [{ listingID: ctx.listingID, item: ctx.item, price: 50, endsAtMs: 86_401_000 }],
    nextID: null,
  });
});

test('it offers a player nothing of their own', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  const page = await ctx.calls.browse(ctx.ada, { afterID: null });

  expect(page).toStrictEqual({ offers: [], nextID: null });
});

test('it shows no listing that the game refused', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  ctx.holds.clear();

  const page = await ctx.calls.browse(ctx.bo, { afterID: null });
  const mine = await ctx.calls.readMine(ctx.ada);

  expect([page.offers, mine.listings]).toStrictEqual([[], []]);
});

test('it keeps one listing when the answer to the first try was lost', async () => {
  const ctx = setupTest();

  await ctx.calls.putUp(ctx.ada, { itemID: 'blade', price: 50, yes: null });

  ctx.replies.push({ kind: 'unknown' });

  await ctx.putUp();

  ctx.clock.nowMs += 5000;

  const again = await ctx.calls.putUp(ctx.ada, { itemID: 'blade', price: 50, yes: null });

  expect([again, [...ctx.holds.keys()]]).toStrictEqual([
    { kind: 'done', moved: [] },
    [ctx.listingID],
  ]);
});

test('it lists an item again, as a new listing, after it was taken back', async () => {
  const ctx = setupTest();

  await ctx.putUp();
  await ctx.calls.takeBack(ctx.ada, { listingID: ctx.listingID });

  ctx.clock.nowMs = 2000;

  await ctx.putUp();

  const mine = await ctx.calls.readMine(ctx.ada);

  expect(mine.listings.map((listing) => listing.listingID)).toStrictEqual(['ada/blade/2000']);
});

test('it lists nothing for an avatar that cannot trade', async () => {
  const ctx = setupTest();
  const hermit = ctx.createPlayer('cy', 'self-found');

  const answer = await ctx.calls.putUp(hermit, { itemID: 'blade', price: 50, yes: null });

  expect(answer).toStrictEqual({ kind: 'cannot-trade' });
});

test('it sells a listing at its price, and shows the seller that it sold', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  const asked = await ctx.calls.buy(ctx.bo, { listingID: ctx.listingID, yes: null });

  await ctx.calls.buy(ctx.bo, { listingID: ctx.listingID, yes: ctx.yes });

  const mine = await ctx.calls.readMine(ctx.ada);

  expect([asked, mine]).toStrictEqual([
    {
      kind: 'needs-yes',
      ask: {
        key: `${ctx.listingID}/bo`,
        moves: [
          {
            kind: 'sell',
            holdID: ctx.listingID,
            itemID: 'blade',
            to: 'bo',
            price: { name: 'gold', amount: 50 },
          },
        ],
      },
    },
    {
      listings: [
        {
          listingID: ctx.listingID,
          item: ctx.item,
          price: 50,
          endsAtMs: 86_401_000,
          state: 'sold',
        },
      ],
    },
  ]);
});

test('it finds out that a purchase with a lost answer went through', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  ctx.replies.push({ kind: 'unknown' });

  const lost = await ctx.calls.buy(ctx.bo, { listingID: ctx.listingID, yes: ctx.yes });
  const again = await ctx.calls.buy(ctx.bo, { listingID: ctx.listingID, yes: null });

  expect([lost, again]).toStrictEqual([{ kind: 'unknown' }, { kind: 'done', moved: [] }]);
});

test('it tells the second of two buyers that the item is gone', async () => {
  const ctx = setupTest();
  const cy = ctx.createPlayer('cy');

  await ctx.putUp();
  await ctx.calls.buy(ctx.bo, { listingID: ctx.listingID, yes: ctx.yes });

  const late = await ctx.calls.buy(cy, { listingID: ctx.listingID, yes: ctx.yes });

  expect(late).toStrictEqual({ kind: 'gone' });
});

test('it sells nothing once the time of a listing has passed, even while the loop is stopped', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  ctx.clock.nowMs = 86_401_000;

  const page = await ctx.calls.browse(ctx.bo, { afterID: null });
  const bought = await ctx.calls.buy(ctx.bo, { listingID: ctx.listingID, yes: ctx.yes });

  expect([page.offers, bought, ctx.sent]).toStrictEqual([[], { kind: 'gone' }, [ctx.listingID]]);
});

test('it gives an item back when its time has passed, and shows the seller that it ran out', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  ctx.clock.nowMs = 86_401_000;

  await ctx.endListing(ctx.listingID);

  const mine = await ctx.calls.readMine(ctx.ada);

  expect([ctx.sent.at(-1), mine.listings.map((listing) => listing.state)]).toStrictEqual([
    `${ctx.listingID}/back`,
    ['ran-out'],
  ]);
});

test('it tries to end a listing again when the game gives no answer', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  ctx.replies.push({ kind: 'unknown' });

  await ctx.endListing(ctx.listingID);

  const before = ctx.shared.read(ctx.listingID)?.kind;

  await ctx.endListing(ctx.listingID);

  expect([before, ctx.shared.read(ctx.listingID)?.kind]).toStrictEqual(['open', 'ran-out']);
});

test('it forgets an ended listing once the seller has had a week to read it', async () => {
  const ctx = setupTest();

  await ctx.putUp();
  await ctx.endListing(ctx.listingID);

  ctx.clock.nowMs += 604_800_000;

  await ctx.endListing(ctx.listingID);

  expect(ctx.shared.read(ctx.listingID)).toBeNull();
});

test('it forgets a listing that the game refused once its time has passed', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  ctx.holds.clear();

  await ctx.endListing(ctx.listingID);

  expect(ctx.shared.read(ctx.listingID)).toBeNull();
});

test('it lets no player take back the listing of another', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  const answer = await ctx.calls.takeBack(ctx.bo, { listingID: ctx.listingID });

  expect([answer, ctx.sent]).toStrictEqual([{ kind: 'gone' }, [ctx.listingID]]);
});

test('it tells a seller who was too late to take an item back that it sold', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  ctx.replies.push({ kind: 'unknown' });

  await ctx.calls.buy(ctx.bo, { listingID: ctx.listingID, yes: ctx.yes });

  const answer = await ctx.calls.takeBack(ctx.ada, { listingID: ctx.listingID });
  const mine = await ctx.calls.readMine(ctx.ada);

  expect([answer, mine.listings.map((listing) => listing.state)]).toStrictEqual([
    { kind: 'gone' },
    ['sold'],
  ]);
});

test('it closes a listing whose terms a restore of the game emptied', async () => {
  const ctx = setupTest();

  await ctx.putUp();

  for (const [id, hold] of ctx.holds) {
    ctx.holds.set(id, { ...hold, terms: [] });
  }

  const page = await ctx.calls.browse(ctx.bo, { afterID: null });
  const mine = await ctx.calls.readMine(ctx.ada);

  expect([page.offers, mine.listings.map((listing) => listing.state)]).toStrictEqual([
    [],
    ['closed'],
  ]);
});
