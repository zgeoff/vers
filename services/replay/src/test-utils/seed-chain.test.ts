import { expect, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedActivity } from './seed-activity';
import { seedChain } from './seed-chain';

test('it writes a chain for an avatar it creates', async () => {
  await using ctx = await createTestDB();

  const chain = await seedChain(ctx);

  const stored = await ctx.db
    .selectFrom('activityChains')
    .selectAll()
    .where('avatarId', '=', chain.avatarId)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ avatarId: chain.avatarId, scopeId: chain.scopeId });
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const chain = await seedChain(ctx, { scopeId: '3_4', verifiedChainIndex: 5 });

  const stored = await ctx.db
    .selectFrom('activityChains')
    .selectAll()
    .where('avatarId', '=', chain.avatarId)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ scopeId: '3_4', verifiedChainIndex: 5 });
});

test('it flags a chain whose activity has appends past the verified cursor', async () => {
  await using ctx = await createTestDB();

  const activity = await seedActivity(ctx, { appendedHead: 3, scopeId: '0_0' });
  const chain = await seedChain(ctx, { avatarId: activity.avatarId, scopeId: '0_0' });

  expect(chain.replayPending).toBeTrue();
});
