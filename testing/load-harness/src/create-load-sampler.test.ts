import { expect, mock, onTestFinished, test } from 'bun:test';
import {
  createActivityRow,
  createAvatarRow,
  createTestDB,
  createTestUser,
  seedActivityCheckpoint,
  seedVerifiedHead,
} from '@vers/service-test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import { makeAnswerQueue } from '@zgeoff/testing/mocks';
import { createLoadSampler } from './create-load-sampler';

async function setupTest() {
  const testDB = await createTestDB({ isolation: 'schema' });

  onTestFinished(() => testDB[Symbol.asyncDispose]());

  return { db: testDB.db };
}

test('it ages a proof that lands after its last tick', async () => {
  const ctx = await setupTest();
  const user = await createTestUser(ctx.db);
  const avatar = await createAvatarRow(ctx.db, { userId: user.user.id });
  const activity = await createActivityRow(ctx.db, { appendedHead: 2, avatarId: avatar.id });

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

  const sampler = await createLoadSampler({
    containerPrefix: 'vers-load-',
    db: ctx.db,
    intervalMs: 60_000,
    readContainerStats: () => Promise.resolve(''),
  });

  await seedVerifiedHead(ctx, { activityID: activity.id, verifiedHead: 2 });

  const recording = await sampler.stop();

  expect(recording.settlementAges).toHaveLength(2);
});

test('it rethrows a failed sample from its stop', async () => {
  const ctx = await setupTest();

  const nextContainerStats = makeAnswerQueue<() => Promise<string>>([
    () => Promise.resolve(''),
    () => Promise.reject(new Error('docker stats failed')),
  ]);

  const readContainerStats = mock(() => nextContainerStats()());

  const sampler = await createLoadSampler({
    containerPrefix: 'vers-load-',
    db: ctx.db,
    intervalMs: 5,
    readContainerStats,
  });

  await waitFor(() => {
    expect(readContainerStats).toHaveBeenCalledTimes(2);
  });

  await expect(sampler.stop()).rejects.toThrow('docker stats failed');
});

test('it records the containers that match its prefix', async () => {
  const ctx = await setupTest();

  const sampler = await createLoadSampler({
    containerPrefix: 'vers-load-',
    db: ctx.db,
    intervalMs: 60_000,
    readContainerStats: () =>
      Promise.resolve(
        [
          '{"Name":"vers-load-postgres-1","CPUPerc":"12.50%","MemUsage":"100MiB / 1GiB"}',
          '{"Name":"other-postgres-1","CPUPerc":"3.00%","MemUsage":"10MiB / 1GiB"}',
        ].join('\n'),
      ),
  });

  const recording = await sampler.stop();

  expect(recording.containers.map((sample) => sample.container)).toStrictEqual([
    'vers-load-postgres-1',
  ]);
});
