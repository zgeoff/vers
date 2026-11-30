import { createDB } from '@vers/db';
import { DEMO_ACCOUNTS } from '@vers/mock-services';
import invariant from 'tiny-invariant';
import { seedStackAccounts } from './seed-stack-accounts';

async function runStackSeed(): Promise<void> {
  const databaseURL = process.env['DATABASE_URL'];

  invariant(databaseURL !== undefined, 'DATABASE_URL must be set to seed the stack database');

  const db = createDB({ databaseURL });

  try {
    await seedStackAccounts(db, DEMO_ACCOUNTS);
  } finally {
    await db.destroy();
  }
}

await runStackSeed();
