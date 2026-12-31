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

test('it updates a verification record', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const verification = seedVerification(ctx, { type: 'onboarding' });

  const result = await client.updateVerification({ id: verification.id, type: '2fa' });

  expect(result).toStrictEqual({ updatedID: verification.id });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  expect(row?.type).toBe('2fa');
});

test('it leaves the record unchanged when no fields are provided', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const verification = seedVerification(ctx, { type: 'onboarding' });

  const result = await client.updateVerification({ id: verification.id });

  expect(result).toStrictEqual({ updatedID: verification.id });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  expect(row?.type).toBe('onboarding');
});

test('it throws NOT_FOUND when no fields are provided and the verification does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  await expect(client.updateVerification({ id: 'does-not-exist' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws NOT_FOUND when the verification does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  await expect(
    client.updateVerification({ id: 'does-not-exist', type: '2fa' }),
  ).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
