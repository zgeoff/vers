import { expect, test } from 'bun:test';
import type { DB } from '@vers/db';
import { createTestDB } from '@vers/service-test-utils/bun';
import type { Kysely } from 'kysely';
import { readCurrentSimVersion } from './read-current-sim-version';
import { seedSimVersion } from './test-utils/seed-sim-version';

async function setupTest(): Promise<{ db: Kysely<DB> } & AsyncDisposable> {
  const db = await createTestDB();

  return { db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it picks the newest active row by deployedAt', async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, {
    deployedAt: new Date('2026-01-01T00:00:00Z'),
    engineHash: 'hash_older',
    status: 'active',
  });

  const newer = await seedSimVersion(ctx, {
    deployedAt: new Date('2026-02-01T00:00:00Z'),
    engineHash: 'hash_newer',
    status: 'active',
  });

  await expect(readCurrentSimVersion(ctx.db)).resolves.toStrictEqual(newer);
});

test('it ignores pruned rows even when they deployed most recently', async () => {
  await using ctx = await setupTest();

  const active = await seedSimVersion(ctx, {
    deployedAt: new Date('2026-01-01T00:00:00Z'),
    engineHash: 'hash_active',
    status: 'active',
  });

  await seedSimVersion(ctx, {
    deployedAt: new Date('2026-02-01T00:00:00Z'),
    engineHash: 'hash_pruned',
    status: 'pruned',
  });

  await expect(readCurrentSimVersion(ctx.db)).resolves.toStrictEqual(active);
});

test('it breaks a deployedAt tie toward the greater engineHash', async () => {
  await using ctx = await setupTest();

  const at = new Date('2026-01-01T00:00:00Z');

  await seedSimVersion(ctx, { deployedAt: at, engineHash: 'hash_a', status: 'active' });

  const winner = await seedSimVersion(ctx, {
    deployedAt: at,
    engineHash: 'hash_b',
    status: 'active',
  });

  await expect(readCurrentSimVersion(ctx.db)).resolves.toStrictEqual(winner);
});

test('it returns undefined when no version is active', async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, { engineHash: 'hash_pruned', status: 'pruned' });

  await expect(readCurrentSimVersion(ctx.db)).resolves.toBeUndefined();
});
