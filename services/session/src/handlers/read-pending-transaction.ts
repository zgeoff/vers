import type { PendingTransactionData } from '@vers/accounts-contract';
import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { toPendingTransactionData } from './to-pending-transaction-data';

interface ReadPendingTransactionOpts {
  readonly input: { readonly id: string };
}

export async function readPendingTransaction(
  db: Kysely<DB>,
  opts: ReadPendingTransactionOpts,
): Promise<PendingTransactionData | null> {
  const row = await db
    .selectFrom('pendingTransactions')
    .selectAll()
    .where('id', '=', opts.input.id)
    .executeTakeFirst();

  if (row === undefined) {
    return null;
  }

  if (row.expiresAt <= new Date()) {
    await db.deleteFrom('pendingTransactions').where('id', '=', row.id).execute();

    return null;
  }

  return toPendingTransactionData(row);
}
