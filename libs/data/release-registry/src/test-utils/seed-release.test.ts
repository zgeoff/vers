import { expect, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedRelease } from './seed-release';

test('it writes a release row with a generated id', async () => {
  await using ctx = await createTestDB();

  const row = await seedRelease(ctx);

  const stored = await ctx.db
    .selectFrom('releases')
    .selectAll()
    .where('id', '=', row.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({ app: row.app, gitSha: row.gitSha, image: row.image });
});

test('it applies the input overrides to the stored row', async () => {
  await using ctx = await createTestDB();

  const row = await seedRelease(ctx, {
    app: 'vers-app-web',
    deployedAt: new Date('2026-01-01T00:00:00Z'),
    gitSha: 'abc123',
  });

  const stored = await ctx.db
    .selectFrom('releases')
    .selectAll()
    .where('id', '=', row.id)
    .executeTakeFirstOrThrow();

  expect(stored).toMatchObject({
    app: 'vers-app-web',
    deployedAt: new Date('2026-01-01T00:00:00Z'),
    gitSha: 'abc123',
  });
});
