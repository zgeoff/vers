import { expect, test } from 'bun:test';
import { readActivityStatus } from './read-activity-status';
import { createTestDB } from './test-support/create-test-db';
import { seedActivity } from './test-utils/seed-activity';
import { seedAvatar } from './test-utils/seed-avatar';
import { seedUser } from './test-utils/seed-user';
import { transitionActivityStatus } from './transition-activity-status';

function setupTest() {
  return createTestDB();
}

test('it reads the status and the parked-from status of an activity', async () => {
  await using ctx = await setupTest();

  await seedUser(ctx, {
    email: 'status-reader@example.com',
    id: 'usr_status_reader',
    name: 'Status Reader',
    username: 'status_reader',
  });

  await seedAvatar(ctx, { id: 'avt_status_reader', name: 'wanderer', userId: 'usr_status_reader' });

  await seedActivity(ctx, {
    avatarId: 'avt_status_reader',
    id: 'act_status_reader',
    lastHash: 'aa11',
    seed: 'bb22',
    startHash: 'aa11',
  });

  await transitionActivityStatus(ctx.db, 'act_status_reader', {
    from: ['active'],
    to: 'parked',
  }).execute();

  const activity = await readActivityStatus(ctx.db, 'act_status_reader');

  expect(activity).toStrictEqual({
    parkedFrom: 'active',
    status: 'parked',
  });
});

test('it returns null for an unknown activity', async () => {
  await using ctx = await setupTest();

  const activity = await readActivityStatus(ctx.db, 'act_missing');

  expect(activity).toBeNull();
});
