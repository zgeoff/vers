import type { PendingTransactionData } from '@vers/accounts-contract';
import { SecureActionSchema } from '@vers/accounts-contract';
import type { AccountsTables } from '../../tables/accounts.generated';

export function toPendingTransactionData(
  row: Readonly<AccountsTables['accounts_pending_transactions']>,
): PendingTransactionData {
  return {
    action: SecureActionSchema.parse(row.action),
    attempts: row.attempts,
    expiresAt: new Date(row.expires_at_ms),
    id: row.id,
    ipAddress: row.ip_address,
    sessionID: row.session_id,
    target: row.target,
  };
}
