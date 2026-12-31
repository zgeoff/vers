import path from 'node:path';
import { parseEnv } from 'node:util';
import { createDB } from '@vers/db';
import { DEMO_ACCOUNTS } from '@vers/mock-services';
import { parseServicePrivateKey } from '@vers/service-auth';
import invariant from 'tiny-invariant';
import { seedStackAccounts } from './seed-stack-accounts';

const STACK_ENV_FILE = path.resolve(import.meta.dirname, '../../stack.env');

async function runStackSeed(): Promise<void> {
  const accountsURL = process.env['ACCOUNTS_SERVICE_URL'];
  const databaseURL = process.env['DATABASE_URL'];

  invariant(accountsURL !== undefined, 'ACCOUNTS_SERVICE_URL must be set to seed the stack');
  invariant(databaseURL !== undefined, 'DATABASE_URL must be set to seed the stack');

  const stackEnvText = await Bun.file(STACK_ENV_FILE).text();

  const privateKeyPEM = parseEnv(stackEnvText)['SERVICE_AUTH_PRIVATE_KEY'];

  invariant(privateKeyPEM !== undefined, 'stack.env carries the shared service key');

  const privateKey = await parseServicePrivateKey(privateKeyPEM);

  const db = createDB({ databaseURL });

  try {
    await seedStackAccounts({ accountsURL, db, privateKey }, DEMO_ACCOUNTS);
  } finally {
    await db.destroy();
  }
}

await runStackSeed();
