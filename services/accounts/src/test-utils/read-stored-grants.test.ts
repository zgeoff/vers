import { expect, test } from 'bun:test';
import { createTestAccounts } from './create-test-accounts';
import { readStoredGrants } from './read-stored-grants';
import { seedGrant } from './seed-grant';

function setupTest() {
  return createTestAccounts();
}

test('it reads no grants from a new file', async () => {
  await using ctx = await setupTest();

  expect(readStoredGrants(ctx.file)).toBeEmpty();
});

test('it reads every stored grant', async () => {
  await using ctx = await setupTest();

  seedGrant(ctx, {
    action: 'ChangeEmail',
    expiresAt: new Date(),
    sessionID: null,
    target: 'first@example.com',
    tokenHash: 'first-hash',
  });

  seedGrant(ctx, {
    action: 'ChangePassword',
    expiresAt: new Date(),
    sessionID: null,
    target: 'second@example.com',
    tokenHash: 'second-hash',
  });

  expect(readStoredGrants(ctx.file).map((grant) => grant.tokenHash)).toIncludeSameMembers([
    'first-hash',
    'second-hash',
  ]);
});
