import type { SessionData } from '@vers/accounts-contract';
import type { AccountsTables } from '../../tables/accounts.generated';

type SessionRow = Readonly<Omit<AccountsTables['accounts_sessions'], 'kind'>>;

export function toSessionData(row: SessionRow): SessionData {
  return {
    createdAt: new Date(row.created_at_ms),
    expiresAt: new Date(row.expires_at_ms),
    id: row.id,
    ipAddress: row.ip_address,
    updatedAt: new Date(row.updated_at_ms),
    userID: row.user_id,
    verified: row.verified === 1,
  };
}
