import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../tables/queries';
import type { StoredPendingTransaction } from './types';

export function readStoredPendingTransaction(
  file: SQLiteFile,
  id: string,
): StoredPendingTransaction | undefined {
  const [row] = file.read(
    queries.selectFrom('accounts_pending_transactions').selectAll().where('id', '=', id),
  );

  return (
    row && {
      action: row.action,
      attempts: row.attempts,
      createdAt: new Date(row.created_at_ms),
      expiresAt: new Date(row.expires_at_ms),
      id: row.id,
      ipAddress: row.ip_address,
      sessionID: row.session_id,
      target: row.target,
    }
  );
}
