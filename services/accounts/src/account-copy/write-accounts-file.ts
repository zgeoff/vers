import { rename, rm } from 'node:fs/promises';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { accountsShape } from '../tables';
import { queries } from '../tables/queries';
import type { CopiedAccounts } from './types';

// The file takes its real name only once it is whole, so a copy that stops partway leaves no file
// that a server could open.
export async function writeAccountsFile(path: string, accounts: CopiedAccounts): Promise<void> {
  const unfinished = `${path}.copying`;

  await removeFile(unfinished);

  try {
    const engine = openBunEngine(unfinished);
    const opened = openFile(engine, accountsShape);

    invariant(opened.kind === 'opened', 'a file that was just made opens');

    const file = opened.file;

    try {
      file.run((tx) => {
        for (const user of accounts.users) {
          tx.all(queries.insertInto('accounts_users').values(user));
        }

        for (const secret of accounts.twoFactorSecrets) {
          tx.all(queries.insertInto('accounts_verifications').values(secret));
        }
      });

      const users = file.read(queries.selectFrom('accounts_users').select('id'));
      const secrets = file.read(queries.selectFrom('accounts_verifications').select('id'));

      if (
        users.length !== accounts.users.length ||
        secrets.length !== accounts.twoFactorSecrets.length
      ) {
        throw new Error(
          `the file holds ${users.length} of ${accounts.users.length} users and ${secrets.length} of ${accounts.twoFactorSecrets.length} two-factor secrets`,
        );
      }

      engine.all('PRAGMA wal_checkpoint(TRUNCATE)', []);
    } finally {
      file.close();
    }

    await rename(unfinished, path);
  } catch (error) {
    await removeFile(unfinished);

    throw error;
  }
}

async function removeFile(path: string): Promise<void> {
  for (const suffix of ['', '-wal', '-shm']) {
    await rm(`${path}${suffix}`, { force: true });
  }
}
