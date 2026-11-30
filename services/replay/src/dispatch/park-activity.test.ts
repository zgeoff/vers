import { expect, test } from 'bun:test';
import { readActivityStatus } from '@vers/db';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedActivity } from '../test-utils/seed-activity';
import { parkActivity } from './park-activity';

async function setupTest() {
  const db = await createTestDB();

  return { db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it parks an active activity', async () => {
  await using ctx = await setupTest();

  const activity = await seedActivity(ctx, { status: 'active' });
  const parked = await parkActivity(ctx.db, activity.id);

  expect(parked).toMatchObject({ id: activity.id, parkedFrom: 'active', status: 'parked' });
});

test('it parks a stopped activity, keeping the status it parked from', async () => {
  await using ctx = await setupTest();

  const activity = await seedActivity(ctx, { status: 'stopped' });
  const parked = await parkActivity(ctx.db, activity.id);

  expect(parked).toMatchObject({ id: activity.id, parkedFrom: 'stopped', status: 'parked' });
});

test('it parks a capped activity, keeping the status it parked from', async () => {
  await using ctx = await setupTest();

  const activity = await seedActivity(ctx, { status: 'capped' });
  const parked = await parkActivity(ctx.db, activity.id);

  expect(parked).toMatchObject({ id: activity.id, parkedFrom: 'capped', status: 'parked' });
});

test('it leaves a quarantined activity untouched', async () => {
  await using ctx = await setupTest();

  const activity = await seedActivity(ctx, { status: 'quarantined' });
  const parked = await parkActivity(ctx.db, activity.id);

  expect(parked).toBeUndefined();

  const row = await readActivityStatus(ctx.db, activity.id);

  expect(row).toStrictEqual({ parkedFrom: null, status: 'quarantined' });
});

test('it leaves a rejected activity untouched', async () => {
  await using ctx = await setupTest();

  const activity = await seedActivity(ctx, { status: 'rejected' });
  const parked = await parkActivity(ctx.db, activity.id);

  expect(parked).toBeUndefined();

  const row = await readActivityStatus(ctx.db, activity.id);

  expect(row).toStrictEqual({ parkedFrom: null, status: 'rejected' });
});

test('it keeps the first parked-from status when the activity is already parked', async () => {
  await using ctx = await setupTest();

  const activity = await seedActivity(ctx, { parkedFrom: 'stopped', status: 'parked' });
  const parked = await parkActivity(ctx.db, activity.id);

  expect(parked).toBeUndefined();

  const row = await readActivityStatus(ctx.db, activity.id);

  expect(row).toStrictEqual({ parkedFrom: 'stopped', status: 'parked' });
});
