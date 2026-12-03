import { expect, test } from 'bun:test';
import { createActivityRow } from '../composites/create-activity-row';
import { createAvatarRow } from '../composites/create-avatar-row';
import { createTestDB } from '../create-test-db';
import { createTestUser } from '../create-test-user';
import { seedVerifiedHead } from './seed-verified-head';

test('it moves the verified head of the activity', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: owner.user.id });
  const activity = await createActivityRow(ctx.db, { appendedHead: 3, avatarId: avatar.id });

  await seedVerifiedHead(ctx, { activityID: activity.id, verifiedHead: 2 });

  const stored = await ctx.db
    .selectFrom('activities')
    .selectAll()
    .where('id', '=', activity.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ verifiedHead: 2 });
});

test('it applies the verified time from the input', async () => {
  await using ctx = await createTestDB();

  const owner = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: owner.user.id });
  const activity = await createActivityRow(ctx.db, { appendedHead: 3, avatarId: avatar.id });

  await seedVerifiedHead(ctx, {
    activityID: activity.id,
    verifiedAt: new Date('2026-01-01T00:00:00Z'),
    verifiedHead: 3,
  });

  const stored = await ctx.db
    .selectFrom('activities')
    .selectAll()
    .where('id', '=', activity.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ verifiedAt: new Date('2026-01-01T00:00:00Z'), verifiedHead: 3 });
});
