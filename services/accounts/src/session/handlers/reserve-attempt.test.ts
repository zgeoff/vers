import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedPendingTransaction } from '../test-utils/seed-pending-transaction';

async function setupTest() {
  const accounts = await createTestAccounts();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(accounts.app, {
    token: viewer.token,
  }).session;

  return { ...accounts, client };
}

test('it reserves an attempt and returns how many remain', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, { attempts: 1 });

  const result = await ctx.client.stepUp.reserveAttempt({ id: transaction.id });

  expect(result).toStrictEqual({ attemptsRemaining: 3 });
});

test('it reserves only the attempts that remain when ten calls arrive at once', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx);

  const results = await Promise.allSettled(
    Array.from({ length: 10 }, () => ctx.client.stepUp.reserveAttempt({ id: transaction.id })),
  );

  const remaining = results.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value.attemptsRemaining] : [],
  );

  expect(remaining).toIncludeSameMembers([4, 3, 2, 1, 0]);
});

test('it lets the last reserved attempt consume the transaction', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, { attempts: 4 });

  await ctx.client.stepUp.reserveAttempt({ id: transaction.id });

  const grant = await ctx.client.stepUp.consumePendingTransaction({
    action: 'TwoFactorAuth',
    id: transaction.id,
    ipAddress: transaction.ipAddress,
    sessionID: transaction.sessionID,
    target: transaction.target,
  });

  expect(grant).toStrictEqual({ token: expect.toBeString() });
});

test('it throws NOT_FOUND once no attempts remain', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, { attempts: 5 });

  await expect(ctx.client.stepUp.reserveAttempt({ id: transaction.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws NOT_FOUND for a transaction that does not exist', async () => {
  await using ctx = await setupTest();

  await expect(ctx.client.stepUp.reserveAttempt({ id: 'does-not-exist' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws NOT_FOUND for an expired transaction', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    expiresAt: new Date(Date.now() - 1000),
  });

  await expect(ctx.client.stepUp.reserveAttempt({ id: transaction.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
