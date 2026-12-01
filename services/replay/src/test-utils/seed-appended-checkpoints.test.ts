import { expect, test } from 'bun:test';
import { buildStateFromSeed } from '@vers/game-utils';
import { createTestDB } from '@vers/service-test-utils/bun';
import invariant from 'tiny-invariant';
import { seedAppendedCheckpoints } from './seed-appended-checkpoints';
import { seedHonestActivity } from './seed-honest-activity';

test('it writes the batch and moves the head and last hash to its last checkpoint', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const fixture = await seedHonestActivity(ctx, {
    appendedHead: 1,
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const rest = fixture.checkpoints.slice(1);
  const last = fixture.checkpoints.at(-1);

  invariant(last, 'the fixture stores checkpoints');

  await seedAppendedCheckpoints(ctx, {
    activityID: fixture.activity.id,
    avatarID: fixture.activity.avatarId,
    checkpoints: rest,
  });

  const stored = await ctx.db
    .selectFrom('activities')
    .select(['appendedHead', 'lastHash'])
    .where('id', '=', fixture.activity.id)
    .executeTakeFirstOrThrow();

  expect(stored).toStrictEqual({
    appendedHead: fixture.checkpoints.length,
    lastHash: last.hash,
  });
});

test('it writes one checkpoint row per batch entry', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const fixture = await seedHonestActivity(ctx, {
    appendedHead: 1,
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  await seedAppendedCheckpoints(ctx, {
    activityID: fixture.activity.id,
    avatarID: fixture.activity.avatarId,
    checkpoints: fixture.checkpoints.slice(1),
  });

  const rows = await ctx.db
    .selectFrom('activityCheckpoints')
    .select('version')
    .where('activityId', '=', fixture.activity.id)
    .orderBy('version')
    .execute();

  expect(rows).toHaveLength(fixture.checkpoints.length);
});
