import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../tables/queries';
import type { StoredVerification } from './types';

export function readStoredVerifications(file: SQLiteFile): ReadonlyArray<StoredVerification> {
  const rows = file.read(queries.selectFrom('accounts_verifications').selectAll());

  return rows.map((row) => ({
    algorithm: row.algorithm,
    charSet: row.char_set,
    createdAt: new Date(row.created_at_ms),
    digits: row.digits,
    expiresAt: row.expires_at_ms === null ? null : new Date(row.expires_at_ms),
    id: row.id,
    lastVerifiedAt: row.last_verified_at_ms === null ? null : new Date(row.last_verified_at_ms),
    lastVerifiedCode: row.last_verified_code,
    period: row.period,
    secret: row.secret,
    target: row.target,
    type: row.type,
  }));
}
