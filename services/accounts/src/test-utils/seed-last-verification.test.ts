import { expect, test } from 'bun:test';
import { seedVerification } from '../verification/test-utils/seed-verification';
import { createTestAccounts } from './create-test-accounts';
import { readStoredVerifications } from './read-stored-verifications';
import { seedLastVerification } from './seed-last-verification';

function setupTest() {
  return createTestAccounts();
}

test('it sets the time the named verification was last verified', async () => {
  await using ctx = await setupTest();

  const verification = seedVerification(ctx);

  seedLastVerification(ctx, verification.id, new Date('2030-01-01T00:00:00.000Z'));

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  expect(row?.lastVerifiedAt).toStrictEqual(new Date('2030-01-01T00:00:00.000Z'));
});
