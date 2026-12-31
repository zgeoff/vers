import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredPendingTransaction } from '../../test-utils/read-stored-pending-transaction';
import { seedPendingTransaction } from '../test-utils/seed-pending-transaction';

function setupTest() {
  return createTestAccounts();
}

test('it leaves the pending transaction intact through the fourth failure', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx);

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;
  let result;

  for (let attempt = 0; attempt < 4; attempt++) {
    result = await client.stepUp.recordFailedAttempt({ id: transaction.id });
  }

  expect(result).toStrictEqual({ attemptsRemaining: 1 });
  expect(readStoredPendingTransaction(ctx.file, transaction.id)).not.toBeUndefined();
});

test('it deletes the pending transaction after the fifth failed attempt', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx);

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;
  let result;

  for (let attempt = 0; attempt < 5; attempt++) {
    result = await client.stepUp.recordFailedAttempt({ id: transaction.id });
  }

  expect(result).toStrictEqual({ attemptsRemaining: 0 });
  expect(readStoredPendingTransaction(ctx.file, transaction.id)).toBeUndefined();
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

  const transaction = seedPendingTransaction(ctx, {
    expiresAt: new Date(Date.now() - 1000),
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.stepUp.recordFailedAttempt({ id: transaction.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
