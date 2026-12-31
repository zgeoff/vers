import type { UserData } from '@vers/accounts-contract';
import type { AccountsTables } from '../../tables/accounts.generated';

export function toUserData(row: Readonly<AccountsTables['accounts_users']>): UserData {
  return {
    createdAt: new Date(row.created_at_ms),
    email: row.email,
    id: row.id,
    name: row.name,
    updatedAt: new Date(row.updated_at_ms),
    username: row.username,
  };
}
