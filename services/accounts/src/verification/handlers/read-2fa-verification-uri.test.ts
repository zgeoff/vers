import { expect, test } from 'bun:test';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedVerification } from '../test-utils/seed-verification';

function setupTest() {
  return createTestAccounts();
}

test('it returns a TOTP auth URI for a pending 2fa setup', async () => {
  await using ctx = await setupTest();

  const client = ctx.createClient().verification;

  seedVerification(ctx, { target: 'setup@example.com', type: '2fa-setup' });

  const result = await client.get2FAVerificationURI({ target: 'setup@example.com' });

  expect(result.otpURI).toStartWith('otpauth://totp/');
});

test('it throws NOT_FOUND when no 2fa setup verification exists for the target', async () => {
  await using ctx = await setupTest();

  const client = ctx.createClient().verification;

  await expect(
    client.get2FAVerificationURI({ target: 'missing@example.com' }),
  ).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
