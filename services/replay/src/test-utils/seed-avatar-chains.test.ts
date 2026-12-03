import { expect, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedAvatarChains } from './seed-avatar-chains';

test('it writes the given number of avatars with two flagged chains each', async () => {
  await using ctx = await createTestDB();

  await seedAvatarChains(ctx, { avatarCount: 3 });

  const avatars = await ctx.db.selectFrom('avatars').select('id').orderBy('id').execute();

  const chains = await ctx.db
    .selectFrom('activityChains')
    .select(['avatarId', 'priority', 'replayPending', 'scopeId'])
    .where('avatarId', '=', 'avt_2')
    .orderBy('priority')
    .execute();

  expect(avatars).toStrictEqual([{ id: 'avt_1' }, { id: 'avt_2' }, { id: 'avt_3' }]);

  expect(chains).toStrictEqual([
    { avatarId: 'avt_2', priority: 0, replayPending: true, scopeId: '0_0' },
    { avatarId: 'avt_2', priority: 10, replayPending: true, scopeId: '0_1' },
  ]);
});

test('it writes a user for each avatar', async () => {
  await using ctx = await createTestDB();

  await seedAvatarChains(ctx, { avatarCount: 2 });

  const users = await ctx.db.selectFrom('users').select('id').orderBy('id').execute();

  expect(users).toStrictEqual([{ id: 'usr_1' }, { id: 'usr_2' }]);
});
