import { expect, test } from 'bun:test';
import type { DB } from '@vers/db';
import { createTestDB } from '@vers/service-test-utils/bun';
import type { Kysely } from 'kysely';
import { readLatestRelease } from './read-latest-release';
import { seedRelease } from './test-utils/seed-release';

async function setupTest(): Promise<{ db: Kysely<DB> } & AsyncDisposable> {
  const db = await createTestDB();

  return { db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it picks the newest row for the app by deployedAt', async () => {
  await using ctx = await setupTest();

  await seedRelease(ctx, {
    app: 'vers-app-web',
    deployedAt: new Date('2026-01-01T00:00:00Z'),
  });

  const newer = await seedRelease(ctx, {
    app: 'vers-app-web',
    deployedAt: new Date('2026-02-01T00:00:00Z'),
  });

  await expect(readLatestRelease(ctx.db, 'vers-app-web')).resolves.toStrictEqual(newer);
});

test('it ignores other apps rows even when they deployed most recently', async () => {
  await using ctx = await setupTest();

  const own = await seedRelease(ctx, {
    app: 'vers-app-web',
    deployedAt: new Date('2026-01-01T00:00:00Z'),
  });

  await seedRelease(ctx, {
    app: 'vers-service-accounts',
    deployedAt: new Date('2026-02-01T00:00:00Z'),
  });

  await expect(readLatestRelease(ctx.db, 'vers-app-web')).resolves.toStrictEqual(own);
});

test('it breaks a deployedAt tie toward the later insert', async () => {
  await using ctx = await setupTest();

  const at = new Date('2026-01-01T00:00:00Z');

  await seedRelease(ctx, { app: 'vers-app-web', deployedAt: at });

  const later = await seedRelease(ctx, { app: 'vers-app-web', deployedAt: at });

  await expect(readLatestRelease(ctx.db, 'vers-app-web')).resolves.toStrictEqual(later);
});

test('it returns undefined when the app has never recorded a release', async () => {
  await using ctx = await setupTest();

  await expect(readLatestRelease(ctx.db, 'vers-app-web')).resolves.toBeUndefined();
});
