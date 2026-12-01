import { expect, test } from 'bun:test';
import { createTestDB } from '../test-support/create-test-db';
import { seedActivity } from './seed-activity';
import { seedAvatar } from './seed-avatar';
import { seedUser } from './seed-user';

test('it writes an active activity for the avatar', async () => {
  await using ctx = await createTestDB();

  const user = await seedUser(ctx);
  const avatar = await seedAvatar(ctx, { userId: user.id });
  const activity = await seedActivity(ctx, { avatarId: avatar.id });

  const stored = await ctx.db
    .selectFrom('activities')
    .selectAll()
    .where('id', '=', activity.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ avatarId: avatar.id, id: activity.id, status: 'active' });
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const user = await seedUser(ctx);
  const avatar = await seedAvatar(ctx, { userId: user.id });

  await seedActivity(ctx, { avatarId: avatar.id, id: 'act_override', scopeId: '3_4' });

  const stored = await ctx.db
    .selectFrom('activities')
    .selectAll()
    .where('id', '=', 'act_override')
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ scopeId: '3_4' });
});
