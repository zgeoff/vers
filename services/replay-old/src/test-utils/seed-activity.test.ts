import { expect, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedActivity } from './seed-activity';
import { seedAvatar } from './seed-avatar';
import { seedChain } from './seed-chain';

test('it writes an activity for an avatar it creates', async () => {
  await using ctx = await createTestDB();

  const activity = await seedActivity(ctx);

  const stored = await ctx.db
    .selectFrom('activities')
    .selectAll()
    .where('id', '=', activity.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ avatarId: activity.avatarId, id: activity.id });
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const avatar = await seedAvatar(ctx);

  const activity = await seedActivity(ctx, {
    appendedHead: 4,
    avatarId: avatar.id,
    scopeId: '1_2',
    status: 'stopped',
  });

  const stored = await ctx.db
    .selectFrom('activities')
    .selectAll()
    .where('id', '=', activity.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({
    appendedHead: 4,
    avatarId: avatar.id,
    scopeId: '1_2',
    status: 'stopped',
  });
});

test('it flags the avatar chain when the activity has appends past the verified cursor', async () => {
  await using ctx = await createTestDB();

  const chain = await seedChain(ctx, { scopeId: '0_0' });

  await seedActivity(ctx, { appendedHead: 3, avatarId: chain.avatarId, scopeId: '0_0' });

  const stored = await ctx.db
    .selectFrom('activityChains')
    .select('replayPending')
    .where('avatarId', '=', chain.avatarId)
    .executeTakeFirstOrThrow();

  expect(stored.replayPending).toBeTrue();
});
