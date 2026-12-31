import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../tables/queries';
import type { StoredUser } from './types';

export function readStoredUser(file: SQLiteFile, id: string): StoredUser | undefined {
  const [row] = file.read(queries.selectFrom('accounts_users').selectAll().where('id', '=', id));

  return (
    row && {
      createdAt: new Date(row.created_at_ms),
      email: row.email,
      id: row.id,
      name: row.name,
      passwordHash: row.password_hash,
      passwordResetToken: row.password_reset_token,
      passwordResetTokenExpiresAt:
        row.password_reset_token_expires_at_ms === null
          ? null
          : new Date(row.password_reset_token_expires_at_ms),
      passwordVersion: row.password_version,
      updatedAt: new Date(row.updated_at_ms),
      username: row.username,
    }
  );
}
