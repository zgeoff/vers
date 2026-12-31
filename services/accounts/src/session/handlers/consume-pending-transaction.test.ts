import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredGrants } from '../../test-utils/read-stored-grants';
import { readStoredPendingTransaction } from '../../test-utils/read-stored-pending-transaction';
import { seedGrant } from '../../test-utils/seed-grant';
import { seedUser } from '../../test-utils/seed-user';
import { seedPendingTransaction } from '../test-utils/seed-pending-transaction';
import { seedSession } from '../test-utils/seed-session';

function setupTest() {
  return createTestAccounts();
}

test('it consumes a matching pending transaction and returns a grant token', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    action: 'TwoFactorAuth',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'user@example.com',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.stepUp.consumePendingTransaction({
    action: 'TwoFactorAuth',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'user@example.com',
  });

  expect(result).toStrictEqual({ token: expect.stringMatching(/^[\w-]{43}$/u) });
});

test('it stores the grant under its token hash with the transaction action, target and session', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id });

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: session.id,
    target: created.user.id,
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const issuedAt = new Date();

  const grant = await client.stepUp.consumePendingTransaction({
    action: 'ChangePassword',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: session.id,
    target: created.user.id,
  });

  expect(readStoredGrants(ctx.file)).toStrictEqual([
    {
      action: 'ChangePassword',
      createdAt: expect.toBeDate(),
      expiresAt: expect.toBeAfter(issuedAt),
      sessionID: session.id,
      target: created.user.id,
      tokenHash: createHash('sha256').update(grant.token).digest('hex'),
    },
  ]);
});

test('it sweeps expired grants when it issues a new one', async () => {
  await using ctx = await setupTest();

  seedGrant(ctx, {
    action: 'ChangeEmail',
    expiresAt: new Date(Date.now() - 1000),
    sessionID: null,
    target: 'expired@example.com',
    tokenHash: 'expired-hash',
  });

  const transaction = seedPendingTransaction(ctx);

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await client.stepUp.consumePendingTransaction({
    action: 'TwoFactorAuth',
    id: transaction.id,
    ipAddress: transaction.ipAddress,
    sessionID: transaction.sessionID,
    target: transaction.target,
  });

  const expired = readStoredGrants(ctx.file).find((grant) => grant.tokenHash === 'expired-hash');

  expect(expired).toBeUndefined();
});

test('it throws NOT_FOUND when consuming the same pending transaction twice', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx);

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await client.stepUp.consumePendingTransaction({
    action: 'TwoFactorAuth',
    id: transaction.id,
    ipAddress: transaction.ipAddress,
    sessionID: transaction.sessionID,
    target: transaction.target,
  });

  await expect(
    client.stepUp.consumePendingTransaction({
      action: 'TwoFactorAuth',
      id: transaction.id,
      ipAddress: transaction.ipAddress,
      sessionID: transaction.sessionID,
      target: transaction.target,
    }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

test('it throws TRANSACTION_MISMATCH and still burns the transaction when a field does not match', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    action: 'TwoFactorAuth',
    target: 'user@example.com',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.stepUp.consumePendingTransaction({
      action: 'TwoFactorAuth',
      id: transaction.id,
      ipAddress: transaction.ipAddress,
      sessionID: transaction.sessionID,
      target: 'someone-else@example.com',
    }),
  ).rejects.toMatchObject({ code: 'TRANSACTION_MISMATCH', data: { field: 'target' } });

  expect(readStoredPendingTransaction(ctx.file, transaction.id)).toBeUndefined();
});

test.each([
  ['action', { action: 'ChangeEmail', ipAddress: '127.0.0.1', sessionID: null, target: 'issued' }],
  [
    'ipAddress',
    { action: 'ChangePassword', ipAddress: '10.0.0.9', sessionID: null, target: 'issued' },
  ],
  [
    'sessionID',
    {
      action: 'ChangePassword',
      ipAddress: '127.0.0.1',
      sessionID: 'other-session',
      target: 'issued',
    },
  ],
  [
    'target',
    { action: 'ChangePassword', ipAddress: '127.0.0.1', sessionID: null, target: 'other' },
  ],
] as const)('it reports a mismatched %s and issues no grant', async (field, presented) => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'issued',
  });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.stepUp.consumePendingTransaction({ ...presented, id: transaction.id }),
  ).rejects.toMatchObject({ code: 'TRANSACTION_MISMATCH', data: { field } });

  expect(readStoredGrants(ctx.file)).toBeEmpty();
});

test('it keeps the pending transaction when issuing its grant fails', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'kept@example.com',
  });

  ctx.engine.all(
    "CREATE TRIGGER refuse_grants BEFORE INSERT ON accounts_step_up_grants BEGIN SELECT RAISE(ABORT, 'refused'); END",
    [],
  );

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.stepUp.consumePendingTransaction({
      action: 'ChangePassword',
      id: transaction.id,
      ipAddress: '127.0.0.1',
      sessionID: null,
      target: 'kept@example.com',
    }),
  ).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });

  expect(readStoredPendingTransaction(ctx.file, transaction.id)?.id).toBe(transaction.id);
});

test('it throws NOT_FOUND for a transaction that does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.stepUp.consumePendingTransaction({
      action: 'TwoFactorAuth',
      id: 'does-not-exist',
      ipAddress: '127.0.0.1',
      sessionID: null,
      target: 'user@example.com',
    }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});
