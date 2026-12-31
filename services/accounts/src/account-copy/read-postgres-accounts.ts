import { createDB } from '@vers/db';
import type { CopiedAccounts } from './types';

export async function readPostgresAccounts(databaseURL: string): Promise<CopiedAccounts> {
  const db = createDB({ databaseURL, resumeDetection: false });

  try {
    return await db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const users = await trx.selectFrom('users').selectAll().execute();

        const verifications = await trx
          .selectFrom('verifications')
          .selectAll()
          .where('type', '=', '2fa')
          .execute();

        return {
          twoFactorSecrets: verifications.map((row) => ({
            algorithm: row.algorithm,
            char_set: row.charSet,
            created_at_ms: row.createdAt.getTime(),
            digits: row.digits,
            expires_at_ms: row.expiresAt?.getTime() ?? null,
            id: row.id,
            last_verified_at_ms: row.lastVerifiedAt?.getTime() ?? null,
            last_verified_code: row.lastVerifiedCode,
            period: row.period,
            secret: row.secret,
            target: row.target,
            type: row.type,
          })),
          users: users.map((row) => ({
            created_at_ms: row.createdAt.getTime(),
            email: row.email,
            id: row.id,
            name: row.name,
            password_hash: row.passwordHash,

            // a reset link or a sign-in under way ends with the copy
            password_reset_token: null,
            password_reset_token_expires_at_ms: null,
            password_version: row.passwordVersion,
            updated_at_ms: row.updatedAt.getTime(),
            username: row.username,
          })),
        };
      });
  } finally {
    await db.destroy();
  }
}
