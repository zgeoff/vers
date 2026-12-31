import { expect, test } from 'bun:test';
import { seedPendingTransaction } from '../session/test-utils/seed-pending-transaction';
import { createTestAccounts } from './create-test-accounts';
import { readStoredPendingTransaction } from './read-stored-pending-transaction';

function setupTest() {
  return createTestAccounts();
}

test('it reads the stored pending transaction with the given id', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx);

  expect(readStoredPendingTransaction(ctx.file, transaction.id)).toStrictEqual(transaction);
});

test('it reads nothing for an id that is not stored', async () => {
  await using ctx = await setupTest();

  expect(readStoredPendingTransaction(ctx.file, 'does-not-exist')).toBeUndefined();
});
