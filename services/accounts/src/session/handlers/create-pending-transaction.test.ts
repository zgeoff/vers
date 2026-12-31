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

test('it creates a pending transaction under the given id', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.stepUp.createPendingTransaction({
    action: 'TwoFactorAuth',
    id: 'pending-1',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'user@example.com',
  });

  expect(result).toStrictEqual({
    action: 'TwoFactorAuth',
    attempts: 0,
    expiresAt: expect.toBeDate(),
    id: 'pending-1',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'user@example.com',
  });
});

test('it throws CONFLICT when the id is already in use', async () => {
  await using ctx = await setupTest();

  seedPendingTransaction(ctx, { id: 'taken' });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.stepUp.createPendingTransaction({
      action: 'TwoFactorAuth',
      id: 'taken',
      ipAddress: '127.0.0.1',
      sessionID: null,
      target: 'user@example.com',
    }),
  ).rejects.toMatchObject({ code: 'CONFLICT' });
});

test('it sweeps expired pending transactions before creating a new one', async () => {
  await using ctx = await setupTest();

  seedPendingTransaction(ctx, {
    expiresAt: new Date(Date.now() - 1000),
    id: 'expired',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await client.stepUp.createPendingTransaction({
    action: 'TwoFactorAuth',
    id: 'fresh',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'user@example.com',
  });

  expect(readStoredPendingTransaction(ctx.file, 'expired')).toBeUndefined();
});
