import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../tables/queries';
import type { StoredSession } from './types';

export function readStoredSession(file: SQLiteFile, id: string): StoredSession | undefined {
  const [row] = file.read(queries.selectFrom('accounts_sessions').selectAll().where('id', '=', id));

  return (
    row && {
      createdAt: new Date(row.created_at_ms),
      expiresAt: new Date(row.expires_at_ms),
      id: row.id,
      ipAddress: row.ip_address,
      previousRefreshToken: row.previous_refresh_token,
      refreshToken: row.refresh_token,
      rotationGraceUntil:
        row.rotation_grace_until_ms === null ? null : new Date(row.rotation_grace_until_ms),
      updatedAt: new Date(row.updated_at_ms),
      userID: row.user_id,
      verified: row.verified === 1,
    }
  );
}
