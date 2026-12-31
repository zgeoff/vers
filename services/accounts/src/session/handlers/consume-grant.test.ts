import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedGrant } from '../../test-utils/seed-grant';
import { seedUser } from '../../test-utils/seed-user';
import { buildGrantTokenHash } from '../build-grant-token-hash';
import { seedPendingTransaction } from '../test-utils/seed-pending-transaction';
import { seedSession } from '../test-utils/seed-session';

async function setupTest() {
  const accounts = await createTestAccounts();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(accounts.app, {
    token: viewer.token,
  }).session;

  return { ...accounts, client };
}

test('it redeems a grant for the action, target and session it was issued for', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id });

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: session.id,
    target: created.user.id,
  });

  const grant = await ctx.client.stepUp.consumePendingTransaction({
    action: 'ChangePassword',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: session.id,
    target: created.user.id,
  });

  const result = await ctx.client.stepUp.consumeGrant({
    action: 'ChangePassword',
    sessionID: session.id,
    target: created.user.id,
    token: grant.token,
  });

  expect(result).toStrictEqual({ consumed: true });
});

test('it refuses a grant presented a second time', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangeEmail',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'reuse@example.com',
  });

  const grant = await ctx.client.stepUp.consumePendingTransaction({
    action: 'ChangeEmail',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'reuse@example.com',
  });

  await ctx.client.stepUp.consumeGrant({
    action: 'ChangeEmail',
    sessionID: null,
    target: 'reuse@example.com',
    token: grant.token,
  });

  const result = await ctx.client.stepUp.consumeGrant({
    action: 'ChangeEmail',
    sessionID: null,
    target: 'reuse@example.com',
    token: grant.token,
  });

  expect(result).toStrictEqual({ consumed: false });
});

test('it refuses an expired grant', async () => {
  await using ctx = await setupTest();

  seedGrant(ctx, {
    action: 'ChangeEmail',
    expiresAt: new Date(Date.now() - 1000),
    sessionID: null,
    target: 'expired@example.com',
    tokenHash: buildGrantTokenHash('expired-grant-token'),
  });

  const result = await ctx.client.stepUp.consumeGrant({
    action: 'ChangeEmail',
    sessionID: null,
    target: 'expired@example.com',
    token: 'expired-grant-token',
  });

  expect(result).toStrictEqual({ consumed: false });
});

test('it refuses a token that was never issued', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.stepUp.consumeGrant({
    action: 'ChangeEmail',
    sessionID: null,
    target: 'unknown@example.com',
    token: 'never-issued-token',
  });

  expect(result).toStrictEqual({ consumed: false });
});

test.each([
  ['a different action', { action: 'ChangeEmail', target: 'issued' }],
  ['a different target', { action: 'ChangePassword', target: 'other' }],
] as const)('it refuses a grant presented for %s', async (_label, presented) => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id });

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: session.id,
    target: 'issued',
  });

  const grant = await ctx.client.stepUp.consumePendingTransaction({
    action: 'ChangePassword',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: session.id,
    target: 'issued',
  });

  const result = await ctx.client.stepUp.consumeGrant({
    action: presented.action,
    sessionID: session.id,
    target: presented.target,
    token: grant.token,
  });

  expect(result).toStrictEqual({ consumed: false });
});

test('it refuses a grant presented under another session', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const issuing = seedSession(ctx, { userID: created.user.id });
  const other = seedSession(ctx, { userID: created.user.id });

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: issuing.id,
    target: created.user.id,
  });

  const grant = await ctx.client.stepUp.consumePendingTransaction({
    action: 'ChangePassword',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: issuing.id,
    target: created.user.id,
  });

  const result = await ctx.client.stepUp.consumeGrant({
    action: 'ChangePassword',
    sessionID: other.id,
    target: created.user.id,
    token: grant.token,
  });

  expect(result).toStrictEqual({ consumed: false });
});

test('it refuses a session-bound grant presented with no session', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id });

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: session.id,
    target: created.user.id,
  });

  const grant = await ctx.client.stepUp.consumePendingTransaction({
    action: 'ChangePassword',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: session.id,
    target: created.user.id,
  });

  const result = await ctx.client.stepUp.consumeGrant({
    action: 'ChangePassword',
    sessionID: null,
    target: created.user.id,
    token: grant.token,
  });

  expect(result).toStrictEqual({ consumed: false });
});

test('it refuses a grant issued with no session when presented under a session', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, { userID: created.user.id });

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangeEmail',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: created.user.id,
  });

  const grant = await ctx.client.stepUp.consumePendingTransaction({
    action: 'ChangeEmail',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: created.user.id,
  });

  const result = await ctx.client.stepUp.consumeGrant({
    action: 'ChangeEmail',
    sessionID: session.id,
    target: created.user.id,
    token: grant.token,
  });

  expect(result).toStrictEqual({ consumed: false });
});

test('it keeps a grant redeemable after a presentation for a different action', async () => {
  await using ctx = await setupTest();

  const transaction = seedPendingTransaction(ctx, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'kept@example.com',
  });

  const grant = await ctx.client.stepUp.consumePendingTransaction({
    action: 'ChangePassword',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'kept@example.com',
  });

  await ctx.client.stepUp.consumeGrant({
    action: 'ChangeEmail',
    sessionID: null,
    target: 'kept@example.com',
    token: grant.token,
  });

  const result = await ctx.client.stepUp.consumeGrant({
    action: 'ChangePassword',
    sessionID: null,
    target: 'kept@example.com',
    token: grant.token,
  });

  expect(result).toStrictEqual({ consumed: true });
});

test('it redeems after a restart a grant issued before it', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'accounts-grant-'));

  onTestFinished(() => rm(folder, { force: true, recursive: true }));

  const path = join(folder, 'accounts.db');

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });
  const first = await createTestAccounts({ path });

  onTestFinished(first.stop);

  const transaction = seedPendingTransaction(first, {
    action: 'ChangePassword',
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'restart@example.com',
  });

  const issuing = buildRPCTestClient<AccountsContract>(first.app, { token: viewer.token }).session;

  const grant = await issuing.stepUp.consumePendingTransaction({
    action: 'ChangePassword',
    id: transaction.id,
    ipAddress: '127.0.0.1',
    sessionID: null,
    target: 'restart@example.com',
  });

  await first.stop();

  await using restarted = await createTestAccounts({ path });

  const client = buildRPCTestClient<AccountsContract>(restarted.app, {
    token: viewer.token,
  }).session;

  const result = await client.stepUp.consumeGrant({
    action: 'ChangePassword',
    sessionID: null,
    target: 'restart@example.com',
    token: grant.token,
  });

  expect(result).toStrictEqual({ consumed: true });
});
