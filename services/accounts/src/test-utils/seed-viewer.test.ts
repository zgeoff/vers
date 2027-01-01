import { expect, test } from 'bun:test';
import { createTestAccounts } from './create-test-accounts';
import { readStoredUser } from './read-stored-user';
import { seedViewer } from './seed-viewer';

function setupTest() {
  return createTestAccounts();
}

test('it seeds a user and returns the player to act as in the named session', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, {
    sessionID: 'this-device',
    user: { email: 'viewer@test.com' },
  });

  expect(readStoredUser(ctx.file, viewer.user.id)?.email).toBe('viewer@test.com');
  expect(viewer.player).toStrictEqual({ accountID: viewer.user.id, sessionID: 'this-device' });
});
