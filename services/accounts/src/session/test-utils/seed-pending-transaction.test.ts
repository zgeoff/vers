import { expect, test } from 'bun:test';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredPendingTransaction } from '../../test-utils/read-stored-pending-transaction';
import { seedPendingTransaction } from './seed-pending-transaction';

function setupTest() {
  return createTestAccounts();
}

test('it inserts a pending-transaction row', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx);

  expect(readStoredPendingTransaction(ctx.file, transaction.id)?.action).toBe('TwoFactorAuth');
});

test('it applies overrides on top of the faker-generated defaults', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    target: 'override@example.com',
  });

  expect(transaction).toMatchObject({ action: 'ChangePassword', target: 'override@example.com' });
});
