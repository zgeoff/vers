import { expect, test } from 'bun:test';
import { createTestAccounts } from './create-test-accounts';
import { readStoredGrants } from './read-stored-grants';
import { seedGrant } from './seed-grant';

function setupTest() {
  return createTestAccounts();
}

test('it inserts a grant row', async () => {
  await using ctx = await setupTest();

  seedGrant(ctx, {
    action: 'ChangeEmail',
    expiresAt: new Date('2030-01-01T00:00:00.000Z'),
    sessionID: null,
    target: 'seeded@example.com',
    tokenHash: 'seeded-hash',
  });

  expect(readStoredGrants(ctx.file)).toStrictEqual([
    {
      action: 'ChangeEmail',
      createdAt: expect.toBeValidDate(),
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      sessionID: null,
      target: 'seeded@example.com',
      tokenHash: 'seeded-hash',
    },
  ]);
});
