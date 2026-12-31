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

test('it deletes a verification record', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const verification = seedVerification(ctx);

  const result = await client.deleteVerification({ id: verification.id });

  expect(result).toStrictEqual({ deletedID: verification.id });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  expect(row).toBeUndefined();
});

test('it throws NOT_FOUND when the verification does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  await expect(client.deleteVerification({ id: 'does-not-exist' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
