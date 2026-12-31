import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedVerification } from '../test-utils/seed-verification';

function setupTest() {
  return createTestAccounts();
}

test('it returns a TOTP auth URI for a pending 2fa setup', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  seedVerification(ctx, { target: 'setup@example.com', type: '2fa-setup' });

  const result = await client.get2FAVerificationURI({ target: 'setup@example.com' });

  expect(result.otpURI).toStartWith('otpauth://totp/');
});

test('it throws NOT_FOUND when no 2fa setup verification exists for the target', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  await expect(
    client.get2FAVerificationURI({ target: 'missing@example.com' }),
  ).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
