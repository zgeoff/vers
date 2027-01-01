import type { CommittedBatch } from '@vers/ledger-checks';
import { z } from 'zod';
import type { LedgerChange } from './src/observations/create-ledger-reader';

const consent = z.object({ signature: z.string(), untilMs: z.int(), by: z.string() });

// Keeps every batch with the goods before and after it, from what each transaction left behind.
export function observeLedger(approvals: ReadonlyMap<string, unknown>) {
  const batches: Array<CommittedBatch & { key: string; feature?: string }> = [];
  let before: LedgerChange['goods'] = { items: [], counts: [] };
  let unexplained = false;

  const record = (change: LedgerChange) => {
    const rows = change.batches;
    const after = change.goods;

    if (rows.length > 1) {
      throw new Error('Ambiguous ledger transaction');
    }

    for (const row of rows) {
      const input: unknown = JSON.parse(row.moves);
      const key = row.key;
      const moves = row.feature ? collectFeatureMoves(input) : collectMints(input);
      const consents = [];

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

const party = z.object({ kind: z.literal('avatar'), avatarID: z.string() });
const faucet = z.object({ kind: z.literal('faucet') });
const count = z.object({ name: z.string(), amount: z.int() });
const goodsSchema = z.object({ items: z.array(z.string()), counts: z.array(count) });

// what each move of a feature takes from whom. A move of a new kind fails here until it is added
const featureMove = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('burn'), from: party, goods: goodsSchema }),
  z.object({
    kind: z.literal('give'),
    from: z.discriminatedUnion('kind', [party, faucet]),
    to: party,
    goods: goodsSchema,
  }),
]);

function collectFeatureMoves(input: unknown): Moves {
  return z
    .array(featureMove)
    .parse(input)
    .flatMap((move) => {
      const from = move.from.kind === 'faucet' ? null : move.from.avatarID;
      const to = move.kind === 'burn' ? null : move.to.avatarID;

      return collectGoodsMoves(move.goods, from, to);
    });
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
