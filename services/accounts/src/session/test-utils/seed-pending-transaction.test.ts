import { expect, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedPendingTransaction } from './seed-pending-transaction';

test('it inserts a pending-transaction row', async () => {
  await using testDB = await createTestDB();

  const transaction = await seedPendingTransaction(testDB);

  const row = await testDB.db
    .selectFrom('pendingTransactions')
    .selectAll()
    .where('id', '=', transaction.id)
    .executeTakeFirstOrThrow();

  expect(row.action).toBe('TwoFactorAuth');
});

test('it applies overrides on top of the faker-generated defaults', async () => {
  await using testDB = await createTestDB();

  const transaction = await seedPendingTransaction(testDB, {
    action: 'ChangePassword',
    target: 'override@example.com',
  });

  expect(transaction).toMatchObject({ action: 'ChangePassword', target: 'override@example.com' });
});
