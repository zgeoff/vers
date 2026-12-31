import { existsSync } from 'node:fs';
import { readPostgresAccounts } from './read-postgres-accounts';
import type { AccountsCopy } from './types';
import { writeAccountsFile } from './write-accounts-file';

interface CopyAccountsFileConfig {
  readonly databaseURL: string | undefined;
  readonly path: string;
}

export async function copyAccountsFile(config: CopyAccountsFileConfig): Promise<AccountsCopy> {
  if (existsSync(config.path)) {
    return { kind: 'file-exists' };
  }

  if (config.databaseURL === undefined) {
    return { kind: 'no-database' };
  }

  const accounts = await readPostgresAccounts(config.databaseURL);

  await writeAccountsFile(config.path, accounts);

  return {
    kind: 'copied',
    twoFactorSecrets: accounts.twoFactorSecrets.length,
    users: accounts.users.length,
  };
}
