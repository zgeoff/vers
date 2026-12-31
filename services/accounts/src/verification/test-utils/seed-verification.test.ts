import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredVerifications } from '../../test-utils/read-stored-verifications';
import { seedVerification } from './seed-verification';

function setupTest() {
  return createTestAccounts();
}

test('it inserts a verification row with faker-generated defaults', async () => {
  await using ctx = await setupTest();

  const verification = seedVerification(ctx);
  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  invariant(row, 'the seeded verification is stored');

  expect(row.type).toBe('onboarding');
});

test('it applies overrides on top of the faker-generated defaults', async () => {
  await using ctx = await setupTest();

  const verification = seedVerification(ctx, {
    target: 'foreign@example.com',
    type: '2fa',
  });

  expect(verification).toMatchObject({ target: 'foreign@example.com', type: '2fa' });
});
