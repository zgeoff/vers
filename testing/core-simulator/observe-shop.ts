import type { CommittedBatch } from '@vers/ledger-checks';
import type { openBunEngine } from '@vers/sqlite-bun';
import { z } from 'zod';

const count = z.object({ name: z.string(), amount: z.int() });
const balance = count.extend({ owner: z.string(), grantID: z.string() });
const item = z.object({ owner: z.string(), itemID: z.string() });
const party = z.object({ avatarID: z.string() });
const burned = z.object({ items: z.array(z.string()) });
const given = z.object({ counts: z.array(count) });
const gearSchema = z.object({ id: z.string() });

const sale = z.tuple([
  z.object({
    kind: z.literal('burn'),
    from: party,
    goods: burned,
  }),
  z.object({ kind: z.literal('give'), to: party, goods: given }),
]);

const consent = z.object({ signature: z.string(), untilMs: z.int(), by: z.string() });

const mint = z.object({
  kind: z.literal('mint'),
  to: z.string(),
  items: z.array(gearSchema),
  counts: z.array(count),
});

const batch = z.object({
  rowid: z.int(),
  feature: z.string(),
  key: z.string(),
  moves: z.string(),
  consents: z.string(),
  done_at_ms: z.int(),
});

export function observeShop(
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
      const moves: Array<CommittedBatch['moves'][number]> = [];
      const consents = [];

      if (row.feature === 'shop') {
        const [burn, give] = sale.parse(input);

        for (const itemID of burn.goods.items) {
          moves.push({ kind: 'item', itemID, from: burn.from.avatarID, to: null });
        }

        for (const value of give.goods.counts) {
          moves.push({ kind: 'count', ...value, from: null, to: give.to.avatarID });
        }

        for (const yes of z.array(consent).parse(JSON.parse(row.consents))) {
          if (
            yes.untilMs > row.done_at_ms &&
            Bun.deepEquals(approvals.get(yes.signature), { key, moves: input, yes })
          ) {
            consents.push({ owner: yes.by, moves: structuredClone(moves) });
          }
        }
      } else {
        for (const move of z.array(mint).parse(input)) {
          for (const gear of move.items) {
            moves.push({ kind: 'item', itemID: gear.id, from: null, to: move.to });
          }

          for (const value of move.counts) {
            moves.push({ kind: 'count', ...value, from: null, to: move.to });
          }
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
