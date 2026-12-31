import { queries } from '../../tables/queries';
import type { StoredPendingTransaction, TestFileDeps } from '../../test-utils/types';
import { createMockPendingTransaction } from './factories/create-mock-pending-transaction';

export function seedPendingTransaction(
  deps: TestFileDeps,
  input: Partial<StoredPendingTransaction> = {},
): StoredPendingTransaction {
  const transaction = createMockPendingTransaction(input);

  deps.file.run((tx) => {
    tx.all(
      queries.insertInto('accounts_pending_transactions').values({
        action: transaction.action,
        attempts: transaction.attempts,
        created_at_ms: transaction.createdAt.getTime(),
        expires_at_ms: transaction.expiresAt.getTime(),
        id: transaction.id,
        ip_address: transaction.ipAddress,
        session_id: transaction.sessionID,
        target: transaction.target,
      }),
    );
  });

  return transaction;
}
