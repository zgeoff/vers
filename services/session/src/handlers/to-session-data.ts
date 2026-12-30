import type { SessionData } from '@vers/accounts-contract';
import type { Sessions } from '@vers/db';
import type { Selectable } from 'kysely';

export function toSessionData(row: Readonly<Selectable<Sessions>>): SessionData {
  return {
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    id: row.id,
    ipAddress: row.ipAddress,
    updatedAt: row.updatedAt,
    userID: row.userId,
    verified: row.verified,
  };
}
