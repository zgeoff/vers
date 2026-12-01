import { expect, test } from 'bun:test';
import { buildStateFromSeed } from '@vers/game-utils';
import { createTestDB } from '@vers/service-test-utils/bun';
import invariant from 'tiny-invariant';
import { seedHonestActivity } from './seed-honest-activity';
import { seedTamperedCheckpoint } from './seed-tampered-checkpoint';

test('it replaces the payload of the stored checkpoint and keeps its hash', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const target = fixture.checkpoints.at(1);

  invariant(target, 'the fixture stores at least two checkpoints');

  await seedTamperedCheckpoint(ctx, {
    activityID: fixture.activity.id,
    payload: { ...target.payload, nextSeed: 'ff'.repeat(16) },
    version: target.version,
  });

  const stored = await ctx.db
    .selectFrom('activityCheckpoints')
    .selectAll()
    .where('activityId', '=', fixture.activity.id)
    .where('version', '=', target.version)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({
    hash: target.hash,
    payload: { nextSeed: 'ff'.repeat(16) },
  });
});

test('it replaces the hash when the input gives one', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const target = fixture.checkpoints.at(1);

  invariant(target, 'the fixture stores at least two checkpoints');

  await seedTamperedCheckpoint(ctx, {
    activityID: fixture.activity.id,
    hash: 'tampered-hash',
    payload: target.payload,
    version: target.version,
  });

  const stored = await ctx.db
    .selectFrom('activityCheckpoints')
    .select('hash')
    .where('activityId', '=', fixture.activity.id)
    .where('version', '=', target.version)
    .executeTakeFirstOrThrow();

  expect(stored.hash).toBe('tampered-hash');
});
