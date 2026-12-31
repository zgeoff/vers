import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredVerifications } from '../../test-utils/read-stored-verifications';
import { seedVerification } from '../test-utils/seed-verification';

function setupTest() {
  return createTestAccounts();
}

test('it returns an existing verification', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const verification = seedVerification(ctx, {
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

  const verification = seedVerification(ctx, {
    expiresAt: new Date(Date.now() - 60_000),
    target: 'expired@example.com',
    type: 'onboarding',
  });

  const found = await client.getVerification({ target: 'expired@example.com', type: 'onboarding' });

  expect(found).toBeNull();

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  expect(row).toBeUndefined();
});
