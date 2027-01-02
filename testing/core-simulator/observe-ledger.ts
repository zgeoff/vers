import type { CommittedBatch } from '@vers/ledger-checks';
import { match } from 'ts-pattern';
import { z } from 'zod';
import type { LedgerChange } from './src/observations/types';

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
      const featureMoves = row.feature ? z.array(featureMove).parse(input) : [];
      const getHoldKey = (holdID: string) => `${row.feature} ${holdID}`;
      const findHold = (holdID: string) => holds.get(getHoldKey(holdID));
      const moves = row.feature ? collectFeatureMoves(featureMoves, findHold) : collectMints(input);

      const consents = collectSellers(featureMoves, findHold).map((owner) => ({
        owner,
        moves: structuredClone(moves),
      }));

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
          consents.push({ owner: yes.by, moves: structuredClone(moves) });
        }
      }

      for (const move of featureMoves) {
        if (move.kind === 'hold') {
          const owner = move.owner.avatarID;
          const isAgreed = consents.some((yes) => yes.owner === owner);

          holds.set(getHoldKey(move.holdID), {
            owner,
            itemID: move.itemID,
            terms: move.terms,
            isAgreed,
          });
        } else if (move.kind === 'sell' || move.kind === 'release') {
          holds.delete(getHoldKey(move.holdID));
        }
      }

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

type Moves = CommittedBatch['moves'];

type FeatureMove = z.infer<typeof featureMove>;

type FindHold = (holdID: string) => ObservedHold | undefined;

function collectFeatureMoves(input: ReadonlyArray<FeatureMove>, findHold: FindHold): Moves {
  return input.flatMap((move): Moves =>
    match(move)
      .with({ kind: 'burn' }, (burn) => collectGoodsMoves(burn.goods, burn.from.avatarID, null))
      .with({ kind: 'give' }, (give) => {
        const from = give.from.kind === 'faucet' ? null : give.from.avatarID;

        return collectGoodsMoves(give.goods, from, give.to.avatarID);
      })
      .with({ kind: 'hold' }, (hold) => [
        { kind: 'hold' as const, itemID: hold.itemID, from: hold.owner.avatarID },
      ])
      .with({ kind: 'sell' }, (sale) => {
        // a sale with no open hold has no seller, which the check refuses
        const seller = findHold(sale.holdID)?.owner ?? null;

        return [
          ...collectGoodsMoves({ items: [sale.itemID], counts: [] }, seller, sale.to),
          ...collectGoodsMoves({ items: [], counts: [sale.price] }, sale.to, seller),
        ];
      })
      .with({ kind: 'release' }, () => [])
      .exhaustive(),
  );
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

const gearSchema = z.object({ id: z.string() });

const mint = z.object({
  kind: z.literal('mint'),
  to: z.string(),
  items: z.array(gearSchema),
  counts: z.array(count),
});

function collectMints(input: unknown): Moves {
  return z
    .array(mint)
    .parse(input)
    .flatMap((move) => {
      const items = move.items.map((gear) => gear.id);

      return collectGoodsMoves({ items, counts: move.counts }, null, move.to);
    });
}

// the sellers whose own terms allow the sale
function collectSellers(input: ReadonlyArray<FeatureMove>, findHold: FindHold): Array<string> {
  return input.flatMap((move) => {
    const hold = move.kind === 'sell' ? findHold(move.holdID) : undefined;

    if (move.kind !== 'sell' || !hold?.isAgreed || hold.itemID !== move.itemID) {
      return [];
    }

    const isOnTerms = hold.terms.some(
      (offer) =>
        (offer.to === 'anyone' || offer.to.includes(move.to)) &&
        Bun.deepEquals(offer.for, move.price),
    );

    return isOnTerms ? [hold.owner] : [];
  });
}
