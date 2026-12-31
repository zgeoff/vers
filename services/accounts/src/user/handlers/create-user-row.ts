import { createId } from '@paralleldrive/cuid2';
import type { AccountsTables } from '../../tables/accounts.generated';
import type { NewUser } from '../types';

export async function createUserRow(
  user: NewUser,
  nowMs: number,
): Promise<AccountsTables['accounts_users']> {
  return {
    created_at_ms: nowMs,
    email: user.email,
    id: createId(),
    name: user.name,
    password_hash: await Bun.password.hash(user.password, 'argon2id'),
    password_reset_token: null,
    password_reset_token_expires_at_ms: null,
    password_version: 0,
    updated_at_ms: nowMs,
    username: user.username,
  };
}
