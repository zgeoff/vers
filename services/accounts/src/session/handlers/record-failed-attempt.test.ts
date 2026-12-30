import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { seedPendingTransaction } from '../test-utils/seed-pending-transaction';

async function setupTest() {
  const db = await createTestDB();
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it leaves the pending transaction intact through the fourth failure', async () => {
  await using ctx = await setupTest();

  const transaction = await seedPendingTransaction(ctx);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;
  let result;

  for (let attempt = 0; attempt < 4; attempt++) {
    result = await client.stepUp.recordFailedAttempt({ id: transaction.id });
  }

  expect(result).toStrictEqual({ attemptsRemaining: 1 });

  const row = await ctx.db
    .selectFrom('pendingTransactions')
    .selectAll()
    .where('id', '=', transaction.id)
    .executeTakeFirst();

  expect(row).not.toBeUndefined();
});

test('it deletes the pending transaction after the fifth failed attempt', async () => {
  await using ctx = await setupTest();

  const transaction = await seedPendingTransaction(ctx);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;
  let result;

  for (let attempt = 0; attempt < 5; attempt++) {
    result = await client.stepUp.recordFailedAttempt({ id: transaction.id });
  }

  expect(result).toStrictEqual({ attemptsRemaining: 0 });

  const row = await ctx.db
    .selectFrom('pendingTransactions')
    .selectAll()
    .where('id', '=', transaction.id)
    .executeTakeFirst();

  expect(row).toBeUndefined();
});

test('it throws NOT_FOUND for a transaction that does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.stepUp.recordFailedAttempt({ id: 'does-not-exist' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws NOT_FOUND for an expired transaction', async () => {
  await using ctx = await setupTest();

  const transaction = await seedPendingTransaction(ctx, {
    expiresAt: new Date(Date.now() - 1000),
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.stepUp.recordFailedAttempt({ id: transaction.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
