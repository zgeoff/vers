import type { Engine } from '@vers/sqlite';
import { z } from 'zod';

const balance = z.object({
  owner: z.string(),
  name: z.string(),
  amount: z.int(),
  grantID: z.string(),
});

const item = z.object({ owner: z.string(), itemID: z.string() });

const batch = z.object({
  rowid: z.int(),
  feature: z.string(),
  key: z.string(),
  moves: z.string(),
  consents: z.string(),
  done_at_ms: z.int(),
});

export const ledgerChange = z.object({
  goods: z.object({ items: z.array(item), counts: z.array(balance) }),
  batches: z.array(batch),
});

export type LedgerChange = z.infer<typeof ledgerChange>;

// Reads who owns what, with each batch that is new since the last read.
export function createLedgerReader(engine: Pick<Engine, 'all'>) {
  const all = engine.all;
  const [last] = all('SELECT MAX(rowid) AS rowid FROM ledger_batches', []);
  let cursor = Number(last?.['rowid'] ?? 0);

  return (): LedgerChange => {
    const change = ledgerChange.parse({
      goods: {
        items: all(
          'SELECT owner,id AS itemID FROM ledger_items WHERE owner IS NOT NULL ORDER BY owner,id',
          [],
        ),
        counts: all(
          'SELECT owner,name,amount,grant_id AS grantID FROM ledger_balances ORDER BY owner,name',
          [],
        ),
      },
      batches: all('SELECT rowid,* FROM ledger_batches WHERE rowid>? ORDER BY rowid', [cursor]),
    });

    cursor = change.batches.at(-1)?.rowid ?? cursor;

    return change;
  };
}
