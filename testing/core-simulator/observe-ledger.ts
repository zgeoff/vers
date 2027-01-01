import type { CommittedBatch } from '@vers/ledger-checks';
import type { openBunEngine } from '@vers/sqlite-bun';
import { z } from 'zod';

const count = z.object({ name: z.string(), amount: z.int() });
const balance = count.extend({ owner: z.string(), grantID: z.string() });
const item = z.object({ owner: z.string(), itemID: z.string() });
const consent = z.object({ signature: z.string(), untilMs: z.int(), by: z.string() });

const batch = z.object({
  rowid: z.int(),
  feature: z.string(),
  key: z.string(),
  moves: z.string(),
  consents: z.string(),
  done_at_ms: z.int(),
});

export function observeLedger(
  engine: ReturnType<typeof openBunEngine>,
  approvals: ReadonlyMap<string, unknown>,
) {
  const all = engine.all;
  const batches: Array<CommittedBatch & { key: string; feature?: string }> = [];
  let cursor = 0;

  const read = () => ({
    items: z
      .array(item)
      .parse(
        all(
          'SELECT owner,id AS itemID FROM ledger_items WHERE owner IS NOT NULL ORDER BY owner,id',
          [],
        ),
      ),
    counts: z
      .array(balance)
      .parse(
        all(
          'SELECT owner,name,amount,grant_id AS grantID FROM ledger_balances ORDER BY owner,name',
          [],
        ),
      ),
  });

  let before = read();
  let unexplained = false;

  const commit = () => {
    const rows = z
      .array(batch)
      .parse(all('SELECT rowid,* FROM ledger_batches WHERE rowid>? ORDER BY rowid', [cursor]));

    const after = read();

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

      cursor = row.rowid;
    }

    if (rows.length === 0 && !Bun.deepEquals(before, after)) {
      unexplained = true;
    }

    before = after;
  };

  return { batches, commit, unexplainedGoods: () => unexplained };
}

type Moves = CommittedBatch['moves'];

const party = z.object({ kind: z.literal('avatar'), avatarID: z.string() });
const faucet = z.object({ kind: z.literal('faucet') });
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
