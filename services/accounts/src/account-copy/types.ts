import type { AccountsTables } from '../tables/accounts.generated';

export interface CopiedAccounts {
  readonly users: ReadonlyArray<AccountsTables['accounts_users']>;
  readonly twoFactorSecrets: ReadonlyArray<AccountsTables['accounts_verifications']>;
}

export type AccountsCopy =
  | { readonly kind: 'copied'; readonly twoFactorSecrets: number; readonly users: number }
  | { readonly kind: 'file-exists' }
  | { readonly kind: 'no-database' };
