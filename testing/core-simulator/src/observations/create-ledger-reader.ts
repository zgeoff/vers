import type { Engine } from '@vers/sqlite';
import { ledgerChange } from './ledger-change';
import type { LedgerChange } from './ledger-change';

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
