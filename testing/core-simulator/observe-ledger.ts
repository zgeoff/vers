import { hashCanonical } from '@vers/canonical-json';
import type { CommittedBatch } from '@vers/ledger-checks';
import { match } from 'ts-pattern';
import { z } from 'zod';
import type { LedgerChange } from './src/observations/types';
import { fillCounts } from './src/rules/fill-counts';

const consent = z.object({ signature: z.string(), untilMs: z.int(), by: z.string() });
const party = z.object({ kind: z.literal('avatar'), avatarID: z.string() });
const faucet = z.object({ kind: z.literal('faucet') });
const count = z.object({ name: z.string(), amount: z.int() });
const goodsSchema = z.object({ items: z.array(z.string()), counts: z.array(count) });
const buyers = z.array(z.string());
const term = z.object({ to: z.union([z.literal('anyone'), buyers]), for: count });

// what each move of a feature takes from whom. A move of a new kind fails here until it is added
const featureMove = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('burn'), from: party, goods: goodsSchema }),
  z.object({
    kind: z.literal('give'),
    from: z.discriminatedUnion('kind', [party, faucet]),
    to: party,
    goods: goodsSchema,
  }),
  z.object({ kind: z.literal('craft'), by: z.string(), itemID: z.string() }),
  z.object({
    kind: z.literal('hold'),
    holdID: z.string(),
    owner: party,
    itemID: z.string(),
    terms: z.array(term),
  }),
  z.object({
    kind: z.literal('sell'),
    holdID: z.string(),
    itemID: z.string(),
    to: z.string(),
    price: count,
  }),
  z.object({ kind: z.literal('release'), holdID: z.string() }),
]);

interface ObservedHold {
  readonly owner: string;
  readonly itemID: string;
  readonly terms: ReadonlyArray<z.infer<typeof term>>;

  // the owner agreed to the terms, so a sale on them needs no second yes
  readonly isAgreed: boolean;
}

type Moves = CommittedBatch['moves'];

type FeatureMove = z.infer<typeof featureMove>;

// Keeps every batch with the goods before and after it, from what each transaction left behind.
export function observeLedger(approvals: ReadonlyMap<string, unknown>) {
  const batches: Array<CommittedBatch & { key: string; feature?: string }> = [];
  let before: LedgerChange['goods'] = { items: [], counts: [] };
  let unexplained = false;

  // each open hold by its feature and its ID. Two features can use the same ID
  const holds = new Map<string, ObservedHold>();

  const record = (change: LedgerChange) => {
    const rows = change.batches;
    const after = change.goods;

    if (rows.length > 1) {
      throw new Error('Ambiguous ledger transaction');
    }

    for (const row of rows) {
      const input: unknown = JSON.parse(row.moves);
      const key = row.key;
      const agreed: Array<string> = [];

      for (const yes of z.array(consent).parse(JSON.parse(row.consents))) {
        if (
          yes.untilMs > row.done_at_ms &&
          Bun.deepEquals(approvals.get(yes.signature), {
            feature: row.feature,
            key,
            moves: input,
            yes,
          })
        ) {
          agreed.push(yes.by);
        }
      }

      // one move after another, because a batch can sell what it has just set aside
      const applyMove = (move: FeatureMove): Moves => {
        if (move.kind === 'hold') {
          const owner = move.owner.avatarID;

          holds.set(`${row.feature} ${move.holdID}`, {
            owner,
            itemID: move.itemID,
            terms: move.terms,
            isAgreed: agreed.includes(owner),
          });
        }

        if (move.kind === 'sell' || move.kind === 'release') {
          const holdKey = `${row.feature} ${move.holdID}`;
          const hold = holds.get(holdKey);

          holds.delete(holdKey);

          return collectMoves(move, hold);
        }

        return collectMoves(move, undefined);
      };

      const moves = row.feature
        ? z
            .array(featureMove)
            .parse(input)
            .flatMap((move) => applyMove(move))
        : collectMints(input, before);

      const consents = agreed.map((owner) => ({ owner, moves: structuredClone(moves) }));

      batches.push({
        key,
        ...(row.feature ? { feature: row.feature } : {}),
        before,
        after,
        moves,
        consents,
      });
    }

    if (rows.length === 0 && !Bun.deepEquals(before, after)) {
      unexplained = true;
    }

    before = after;
  };

  return { batches, record, unexplainedGoods: () => unexplained };
}

function collectMoves(move: FeatureMove, hold: ObservedHold | undefined): Moves {
  return match(move)
    .returnType<Moves>()
    .with({ kind: 'burn' }, (burn) => collectGoodsMoves(burn.goods, burn.from.avatarID, null))
    .with({ kind: 'give' }, (give) => {
      const from = give.from.kind === 'faucet' ? null : give.from.avatarID;

      return collectGoodsMoves(give.goods, from, give.to.avatarID);
    })
    .with({ kind: 'craft' }, (craft) => [
      { kind: 'item', itemID: craft.itemID, from: craft.by, to: null },
      {
        kind: 'item',
        itemID: hashCanonical('crafted-item', { madeFrom: [craft.itemID] }),
        from: null,
        to: craft.by,
      },
    ])
    .with({ kind: 'hold' }, (set) => [
      { kind: 'hold', itemID: set.itemID, from: set.owner.avatarID },
    ])
    .with({ kind: 'sell' }, (sale) => {
      // the check refuses a sale off the terms of an open hold, because this seller owns nothing
      const seller = hold && isOnTerms(sale, hold) ? hold.owner : '';

      return [
        { kind: 'item', itemID: sale.itemID, from: seller, to: sale.to, isOnTerms: true },
        ...collectGoodsMoves({ items: [], counts: [sale.price] }, sale.to, seller),
      ];
    })
    .with({ kind: 'release' }, () => [])
    .exhaustive();
}

function collectGoodsMoves(
  goods: z.infer<typeof goodsSchema>,
  from: string | null,
  to: string | null,
): Array<Moves[number]> {
  return [
    ...goods.items.map((itemID) => ({ kind: 'item' as const, itemID, from, to })),
    ...goods.counts.map((moved) => ({
      kind: 'count' as const,
      name: moved.name,
      amount: moved.amount,
      from,
      to,
    })),
  ];
}

// the seller agreed to the hold, and its terms allow this buyer at this price
function isOnTerms(sale: Extract<FeatureMove, { kind: 'sell' }>, hold: ObservedHold): boolean {
  return (
    hold.isAgreed &&
    hold.itemID === sale.itemID &&
    hold.terms.some(
      (offer) =>
        (offer.to === 'anyone' || offer.to.includes(sale.to)) &&
        Bun.deepEquals(offer.for, sale.price),
    )
  );
}

const gearSchema = z.object({ id: z.string() });

const mint = z.object({
  kind: z.literal('mint'),
  to: z.string(),
  items: z.array(gearSchema),
  counts: z.array(count),
});

function collectMints(input: unknown, before: LedgerChange['goods']): Moves {
  return z
    .array(mint)
    .parse(input)
    .flatMap((move) => {
      const items = move.items.map((gear) => gear.id);
      const held = before.counts.filter((row) => row.owner === move.to);

      return collectGoodsMoves({ items, counts: fillCounts(move.counts, held) }, null, move.to);
    });
}
