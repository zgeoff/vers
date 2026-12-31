import { expect, test } from 'bun:test';
import * as jose from 'jose';
import { createTestAccounts } from './create-test-accounts';
import { readStoredUser } from './read-stored-user';
import { seedViewer } from './seed-viewer';

function setupTest() {
  return createTestAccounts();
}

test('it seeds a user and returns a token acting as them in the named session', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, {
    sessionID: 'this-device',
    user: { email: 'viewer@test.com' },
  });

  expect(readStoredUser(ctx.file, viewer.user.id)?.email).toBe('viewer@test.com');

  expect(jose.decodeJwt(viewer.token)).toMatchObject({
    aud: 'service-accounts',
    sid: 'this-device',
    sub: viewer.user.id,
  });
});
