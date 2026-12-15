import { expect, test } from 'bun:test';
import { createActivityRow } from '../composites/create-activity-row';
import { createAvatarRow } from '../composites/create-avatar-row';
import { createTestDB } from '../create-test-db';
import { createTestUser } from '../create-test-user';
import { seedActivityCheckpoint } from './seed-activity-checkpoint';

test('it writes a checkpoint for the activity', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: owner.user.id });
  const activity = await createActivityRow(ctx.db, { avatarId: avatar.id });

  await seedActivityCheckpoint(ctx, { activityId: activity.id });

  const stored = await ctx.db
    .selectFrom('activityCheckpoints')
    .selectAll()
    .where('activityId', '=', activity.id)
    .execute();

  expect(stored).toMatchObject([{ activityId: activity.id, payload: {}, version: 1 }]);
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: owner.user.id });
  const activity = await createActivityRow(ctx.db, { avatarId: avatar.id });

  await seedActivityCheckpoint(ctx, {
    activityId: activity.id,
    hash: 'hash-2',
    prevHash: 'hash-1',
    version: 2,
  });

  const stored = await ctx.db
    .selectFrom('activityCheckpoints')
    .selectAll()
    .where('activityId', '=', activity.id)
    .execute();

  expect(stored).toMatchObject([{ hash: 'hash-2', prevHash: 'hash-1', version: 2 }]);
});
