import { expect, test } from 'bun:test';
import { seedSession } from '../session/test-utils/seed-session';
import { createTestAccounts } from './create-test-accounts';
import { readStoredSession } from './read-stored-session';
import { seedUser } from './seed-user';

function setupTest() {
  return createTestAccounts();
}

test('it reads the stored session with the given id', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const session = seedSession(ctx, {
    rotationGraceUntil: new Date('2030-01-01T00:00:00.000Z'),
    userID: created.user.id,
    verified: true,
  });

  expect(readStoredSession(ctx.file, session.id)).toStrictEqual(session);
});

test('it reads nothing for an id that is not stored', async () => {
  await using ctx = await setupTest();

  expect(readStoredSession(ctx.file, 'does-not-exist')).toBeUndefined();
});
