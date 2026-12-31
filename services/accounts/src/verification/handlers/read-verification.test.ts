import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { seedVerification } from '../test-utils/seed-verification';

async function setupTest() {
  const db = await createTestDB();
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it returns an existing verification', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const verification = await seedVerification(ctx, {
    target: 'existing@example.com',
    type: 'onboarding',
  });

  const found = await client.getVerification({
    target: 'existing@example.com',
    type: 'onboarding',
  });

  expect(found).toStrictEqual({
    id: verification.id,
    target: 'existing@example.com',
    type: 'onboarding',
  });
});

test('it returns null for a non-existent verification', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const found = await client.getVerification({ target: 'missing@example.com', type: 'onboarding' });

  expect(found).toBeNull();
});

test('it deletes an expired verification and returns null', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const verification = await seedVerification(ctx, {
    expiresAt: new Date(Date.now() - 60_000),
    target: 'expired@example.com',
    type: 'onboarding',
  });

  const found = await client.getVerification({ target: 'expired@example.com', type: 'onboarding' });

  expect(found).toBeNull();

  const row = await ctx.db
    .selectFrom('verifications')
    .selectAll()
    .where('id', '=', verification.id)
    .executeTakeFirst();

  expect(row).toBeUndefined();
});
