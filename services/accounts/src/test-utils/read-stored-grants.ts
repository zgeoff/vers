import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../tables/queries';
import type { StoredGrant } from './types';

export function readStoredGrants(file: SQLiteFile): ReadonlyArray<StoredGrant> {
  const rows = file.read(queries.selectFrom('accounts_step_up_grants').selectAll());

  return rows.map((row) => ({
    action: row.action,
    createdAt: new Date(row.created_at_ms),
    expiresAt: new Date(row.expires_at_ms),
    sessionID: row.session_id,
    target: row.target,
    tokenHash: row.token_hash,
  }));
}
