import { expect, test } from 'bun:test';
import { buildStateFromSeed } from '@vers/game-utils';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedHonestActivity } from './seed-honest-activity';
import { seedTamperedEncounterNode } from './seed-tampered-encounter-node';

test('it replaces the stamped encounter node of the stored activity', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  await seedTamperedEncounterNode(ctx, {
    activityID: fixture.activity.id,
    encounterNode: { difficulty: 999, poolID: 'tampered-pool' },
  });

  const stored = await ctx.db
    .selectFrom('activities')
    .select('encounterNode')
    .where('id', '=', fixture.activity.id)
    .executeTakeFirstOrThrow();

  expect(stored).toStrictEqual({ encounterNode: { difficulty: 999, poolID: 'tampered-pool' } });
});

test('it leaves the stored checkpoints of the activity alone', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  await seedTamperedEncounterNode(ctx, {
    activityID: fixture.activity.id,
    encounterNode: { difficulty: 1 },
  });

  const stored = await ctx.db
    .selectFrom('activityCheckpoints')
    .select('hash')
    .where('activityId', '=', fixture.activity.id)
    .orderBy('version')
    .execute();

  expect(stored.map((row) => row.hash)).toStrictEqual(
    fixture.checkpoints.map((checkpoint) => checkpoint.hash),
  );
});
