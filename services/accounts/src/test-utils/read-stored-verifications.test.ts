import { expect, test } from 'bun:test';
import { seedVerification } from '../verification/test-utils/seed-verification';
import { createTestAccounts } from './create-test-accounts';
import { readStoredVerifications } from './read-stored-verifications';

function setupTest() {
  return createTestAccounts();
}

test('it reads no verifications from a new file', async () => {
  await using ctx = await setupTest();

  expect(readStoredVerifications(ctx.file)).toBeEmpty();
});

test('it reads each stored verification whole', async () => {
  await using ctx = await setupTest();

  const verification = seedVerification(ctx);

  expect(readStoredVerifications(ctx.file)).toStrictEqual([verification]);
});
