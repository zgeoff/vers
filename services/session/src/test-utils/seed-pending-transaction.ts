import type { DB, PendingTransactions } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';
import { createMockPendingTransaction } from './factories/create-mock-pending-transaction';

interface PendingTransactionSeedDeps {
  readonly db: Kysely<DB>;
}

export function seedPendingTransaction(
  deps: Readonly<PendingTransactionSeedDeps>,
  input: Readonly<Partial<Insertable<PendingTransactions>>> = {},
): Promise<Selectable<PendingTransactions>> {
  const row = createMockPendingTransaction(input);

  return deps.db
    .insertInto('pendingTransactions')
    .values(row)
    .returningAll()
    .executeTakeFirstOrThrow();
}
