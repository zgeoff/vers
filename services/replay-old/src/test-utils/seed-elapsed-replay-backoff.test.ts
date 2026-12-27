import { expect, test } from 'bun:test';
import { buildStateFromSeed } from '@vers/game-utils';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedElapsedReplayBackoff } from './seed-elapsed-replay-backoff';
import { seedHonestActivity } from './seed-honest-activity';

test('it sets the backoff deadline of the activity in the past', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  await seedElapsedReplayBackoff(ctx, { activityID: fixture.activity.id });

  const stored = await ctx.db
    .selectFrom('activities')
    .select('replayBackoffUntil')
    .where('id', '=', fixture.activity.id)
    .executeTakeFirstOrThrow();

  expect(stored.replayBackoffUntil).toBeBefore(new Date());
});

test('it sets the backoff deadline the input gives', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  await seedElapsedReplayBackoff(ctx, {
    activityID: fixture.activity.id,
    backoffUntil: new Date('2020-01-01T00:00:00.000Z'),
  });

  const stored = await ctx.db
    .selectFrom('activities')
    .select('replayBackoffUntil')
    .where('id', '=', fixture.activity.id)
    .executeTakeFirstOrThrow();

  expect(stored.replayBackoffUntil).toStrictEqual(new Date('2020-01-01T00:00:00.000Z'));
});
