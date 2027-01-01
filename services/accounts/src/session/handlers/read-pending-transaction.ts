import type { PendingTransactionData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import { toPendingTransactionData } from './to-pending-transaction-data';

interface ReadPendingTransactionOpts {
  readonly input: { readonly id: string };
}

export function readPendingTransaction(
  file: SQLiteFile,
  clock: Clock,
  opts: ReadPendingTransactionOpts,
): PendingTransactionData | null {
  return file.run((tx) => {
    const [row] = tx.all(
      queries
        .selectFrom('accounts_pending_transactions')
        .selectAll()
        .where('id', '=', opts.input.id),
    );

    if (row === undefined) {
      return null;
    }

    if (row.expires_at_ms <= clock.now()) {
      tx.all(queries.deleteFrom('accounts_pending_transactions').where('id', '=', opts.input.id));

      return null;
    }

    return toPendingTransactionData(row);
  });
}
