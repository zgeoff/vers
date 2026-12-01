import { expect, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedSimVersion } from './seed-sim-version';

test('it writes a sim version row', async () => {
  await using ctx = await createTestDB();

  const row = await seedSimVersion(ctx);

  const stored = await ctx.db
    .selectFrom('simVersions')
    .selectAll()
    .where('engineHash', '=', row.engineHash)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ engineHash: row.engineHash, status: 'active' });
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  await seedSimVersion(ctx, {
    engineHash: 'hash_override',
    providerUrl: 'http://127.0.0.1:1',
    status: 'pruned',
  });

  const stored = await ctx.db
    .selectFrom('simVersions')
    .selectAll()
    .where('engineHash', '=', 'hash_override')
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ providerUrl: 'http://127.0.0.1:1', status: 'pruned' });
});
