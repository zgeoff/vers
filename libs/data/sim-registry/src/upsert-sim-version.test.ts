import { expect, test } from 'bun:test';
import type { DB } from '@vers/db';
import { createTestDB } from '@vers/service-test-utils/bun';
import type { Kysely } from 'kysely';
import { readSimVersion } from './read-sim-version';
import { seedSimVersion } from './test-utils/seed-sim-version';
import { upsertSimVersion } from './upsert-sim-version';

async function setupTest(): Promise<{ db: Kysely<DB> } & AsyncDisposable> {
  const db = await createTestDB();

  return { db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it inserts a new row for an unregistered engine hash', async () => {
  await using ctx = await setupTest();

  const before = Date.now();

  const row = await upsertSimVersion(ctx.db, {
    bunVersion: '1.4.3',
    engineHash: 'hash_new',
    imageRef: 'registry.fly.io/vers-sim:new',
    maxContentVersion: '2',
    providerURL: 'https://sim-new.internal',
    retentionDays: 30,
  });

  expect(row).toMatchObject({
    bunVersion: '1.4.3',
    engineHash: 'hash_new',
    imageRef: 'registry.fly.io/vers-sim:new',
    maxContentVersion: '2',
    providerUrl: 'https://sim-new.internal',
    status: 'active',
  });

  const retentionMs = row.retainedUntil.getTime() - before;

  expect(retentionMs).toBeWithin(29 * 24 * 60 * 60 * 1000, 31 * 24 * 60 * 60 * 1000);
});

test('it retains a version for exactly the given number of days', async () => {
  await using ctx = await setupTest();

  const before = Date.now();

  const row = await upsertSimVersion(ctx.db, {
    bunVersion: '1.4.3',
    engineHash: 'hash_short',
    imageRef: 'registry.fly.io/vers-sim:short',
    maxContentVersion: '2',
    providerURL: 'https://sim-short.internal',
    retentionDays: 3,
  });

  const retentionMs = row.retainedUntil.getTime() - before;

  expect(retentionMs).toBeWithin(2 * 24 * 60 * 60 * 1000, 4 * 24 * 60 * 60 * 1000);
});

test('it refreshes image, provider, bun version, max content version, deploy time, retention, and revives a pruned row on conflict', async () => {
  await using ctx = await setupTest();

  const existing = await seedSimVersion(ctx, {
    bunVersion: '1.2.0',
    deployedAt: new Date('2026-01-01T00:00:00Z'),
    engineHash: 'hash_existing',
    imageRef: 'registry.fly.io/vers-sim:old',
    maxContentVersion: '1',
    providerUrl: 'https://sim-old.internal',
    retainedUntil: new Date('2026-01-31T00:00:00Z'),
    status: 'pruned',
  });

  const updated = await upsertSimVersion(ctx.db, {
    bunVersion: '1.4.3',
    engineHash: 'hash_existing',
    imageRef: 'registry.fly.io/vers-sim:rebuilt',
    maxContentVersion: '2',
    providerURL: 'https://sim-rebuilt.internal',
    retentionDays: 30,
  });

  expect(updated).toMatchObject({
    bunVersion: '1.4.3',
    engineHash: 'hash_existing',
    imageRef: 'registry.fly.io/vers-sim:rebuilt',
    maxContentVersion: '2',
    providerUrl: 'https://sim-rebuilt.internal',
    status: 'active',
  });

  expect(updated.deployedAt.getTime()).toBeGreaterThan(existing.deployedAt.getTime());
  expect(updated.retainedUntil.getTime()).toBeGreaterThan(existing.retainedUntil.getTime());
});

test('it does not insert a second row on conflict', async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, { engineHash: 'hash_existing' });

  await upsertSimVersion(ctx.db, {
    bunVersion: '1.4.3',
    engineHash: 'hash_existing',
    imageRef: 'registry.fly.io/vers-sim:rebuilt',
    maxContentVersion: '2',
    providerURL: 'https://sim-rebuilt.internal',
    retentionDays: 30,
  });

  const rows = await ctx.db
    .selectFrom('simVersions')
    .selectAll()
    .where('engineHash', '=', 'hash_existing')
    .execute();

  expect(rows).toHaveLength(1);
});

test('it gives the version it replaces its full retention days from now', async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, {
    deployedAt: new Date('2026-01-01T00:00:00Z'),
    engineHash: 'hash_replaced',
    retainedUntil: new Date('2026-01-04T00:00:00Z'),
  });

  const deployed = await upsertSimVersion(ctx.db, {
    bunVersion: '1.4.3',
    engineHash: 'hash_new',
    imageRef: 'registry.fly.io/vers-sim:new',
    maxContentVersion: '2',
    providerURL: 'https://sim-new.internal',
    retentionDays: 3,
  });

  const replaced = await readSimVersion(ctx.db, 'hash_replaced');

  expect(replaced?.retainedUntil).toStrictEqual(deployed.retainedUntil);
});

test('it leaves the date of a version replaced earlier', async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, {
    deployedAt: new Date('2026-01-01T00:00:00Z'),
    engineHash: 'hash_replaced_earlier',
    retainedUntil: new Date('2026-01-08T00:00:00Z'),
  });

  await seedSimVersion(ctx, {
    deployedAt: new Date('2026-01-05T00:00:00Z'),
    engineHash: 'hash_current',
  });

  await upsertSimVersion(ctx.db, {
    bunVersion: '1.4.3',
    engineHash: 'hash_new',
    imageRef: 'registry.fly.io/vers-sim:new',
    maxContentVersion: '2',
    providerURL: 'https://sim-new.internal',
    retentionDays: 3,
  });

  const replacedEarlier = await readSimVersion(ctx.db, 'hash_replaced_earlier');

  expect(replacedEarlier?.retainedUntil).toStrictEqual(new Date('2026-01-08T00:00:00Z'));
});

test('it leaves every other version alone when it deploys the current one again', async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, {
    deployedAt: new Date('2026-01-01T00:00:00Z'),
    engineHash: 'hash_replaced',
    retainedUntil: new Date('2026-01-08T00:00:00Z'),
  });

  await seedSimVersion(ctx, {
    deployedAt: new Date('2026-01-05T00:00:00Z'),
    engineHash: 'hash_current',
  });

  await upsertSimVersion(ctx.db, {
    bunVersion: '1.4.3',
    engineHash: 'hash_current',
    imageRef: 'registry.fly.io/vers-sim:rebuilt',
    maxContentVersion: '2',
    providerURL: 'https://sim-current.internal',
    retentionDays: 3,
  });

  const replaced = await readSimVersion(ctx.db, 'hash_replaced');

  expect(replaced?.retainedUntil).toStrictEqual(new Date('2026-01-08T00:00:00Z'));
});
