import { expect, onTestFinished, test } from 'bun:test';
import {
  createActivityRow,
  createAvatarRow,
  createTestDB,
  createTestUser,
  seedActivityCheckpoint,
  seedVerifiedHead,
} from '@vers/service-test-utils/bun';
import { makeReadVerifiedAges } from './make-read-verified-ages';

async function setupTest() {
  const testDB = await createTestDB({ isolation: 'schema' });

  onTestFinished(() => testDB[Symbol.asyncDispose]());

  return { db: testDB.db };
}

test('it reads one age for each checkpoint proved since the last read', async () => {
  const ctx = await setupTest();
  const user = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: user.user.id });
  const activity = await createActivityRow(ctx.db, { appendedHead: 3, avatarId: avatar.id });

  await seedActivityCheckpoint(ctx, {
    activityId: activity.id,
    appendedAt: new Date().toISOString(),
    hash: 'h1',
    payload: {},
    prevHash: 'h0',
    version: 1,
  });

  await seedActivityCheckpoint(ctx, {
    activityId: activity.id,
    appendedAt: new Date().toISOString(),
    hash: 'h2',
    payload: {},
    prevHash: 'h1',
    version: 2,
  });

  await seedActivityCheckpoint(ctx, {
    activityId: activity.id,
    appendedAt: new Date().toISOString(),
    hash: 'h3',
    payload: {},
    prevHash: 'h2',
    version: 3,
  });

  const readVerifiedAges = makeReadVerifiedAges(ctx.db);

  await readVerifiedAges();
  await seedVerifiedHead(ctx, { activityID: activity.id, verifiedHead: 2 });

  const ages = await readVerifiedAges();

  expect(ages).toHaveLength(2);
  expect(ages).toSatisfyAll((ageMs: number) => ageMs >= 0 && ageMs < 5000);
});

test('it reads no age for a checkpoint proved before its first read', async () => {
  const ctx = await setupTest();
  const user = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: user.user.id });

  const activity = await createActivityRow(ctx.db, {
    appendedHead: 1,
    avatarId: avatar.id,
    verifiedHead: 1,
  });

  await seedActivityCheckpoint(ctx, {
    activityId: activity.id,
    hash: 'h1',
    payload: {},
    prevHash: 'h0',
    version: 1,
  });

  const readVerifiedAges = makeReadVerifiedAges(ctx.db);

  const ages = await readVerifiedAges();

  expect(ages).toStrictEqual([]);
});

test('it reads the age of a proof whose transaction commits after a read', async () => {
  const ctx = await setupTest();
  const user = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: user.user.id });
  const activity = await createActivityRow(ctx.db, { appendedHead: 1, avatarId: avatar.id });

  await seedActivityCheckpoint(ctx, {
    activityId: activity.id,
    hash: 'h1',
    payload: {},
    prevHash: 'h0',
    version: 1,
  });

  const readVerifiedAges = makeReadVerifiedAges(ctx.db);
  const updated = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();

  await readVerifiedAges();

  const apply = ctx.db.transaction().execute(async (trx) => {
    await seedVerifiedHead(
      { db: trx },
      { activityID: activity.id, verifiedAt: new Date(), verifiedHead: 1 },
    );

    updated.resolve();

    await release.promise;
  });

  await updated.promise;

  const whileOpen = await readVerifiedAges();

  release.resolve();

  await apply;

  const afterCommit = await readVerifiedAges();

  expect(whileOpen).toStrictEqual([]);
  expect(afterCommit).toHaveLength(1);
});
