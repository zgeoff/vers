import { expect, test } from 'bun:test';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredPendingTransaction } from '../../test-utils/read-stored-pending-transaction';
import { seedPendingTransaction } from '../test-utils/seed-pending-transaction';

function setupTest() {
  return createTestAccounts();
}

test('it returns an existing pending transaction by id', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx);
  const client = ctx.createClient().session;

  const found = await client.stepUp.getPendingTransaction({ id: transaction.id });

  expect(found).toStrictEqual({
    action: 'TwoFactorAuth',
    attempts: transaction.attempts,
    expiresAt: transaction.expiresAt,
    id: transaction.id,
    ipAddress: transaction.ipAddress,
    sessionID: transaction.sessionID,
    target: transaction.target,
  });
});

test('it returns null for an id that does not exist', async () => {
  await using ctx = await setupTest();

  const client = ctx.createClient().session;

  const found = await client.stepUp.getPendingTransaction({ id: 'does-not-exist' });

  expect(found).toBeNull();
});

test('it lazy-deletes and returns null for an expired transaction', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    expiresAt: new Date(Date.now() - 1000),
  });

  const client = ctx.createClient().session;

  const found = await client.stepUp.getPendingTransaction({ id: transaction.id });

  expect(found).toBeNull();
  expect(readStoredPendingTransaction(ctx.file, transaction.id)).toBeUndefined();
});

test('it never increments attempts while reading', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx);
  const client = ctx.createClient().session;

  await client.stepUp.getPendingTransaction({ id: transaction.id });
  await client.stepUp.getPendingTransaction({ id: transaction.id });

  expect(readStoredPendingTransaction(ctx.file, transaction.id)?.attempts).toBe(0);
});
