import { expect, test } from 'bun:test';
import { createMockActivityData } from '@vers/contract-activity/test-utils';
import { ActivityFailureAction } from '@vers/idle-core';
import { readAllActivityStarts } from '../submission/read-all-activity-starts';
import { readLastPlayed } from '../submission/read-last-played';
import { writeNodeSeeds } from '../submission/write-node-seeds';
import { writePendingStopIntent } from '../submission/write-pending-stop-intent';
import { writeQueuedCheckpoint } from '../submission/write-queued-checkpoint';
import { writeStartStamps } from '../submission/write-start-stamps';
import { createStubWorkerContext } from '../test-utils/create-stub-worker-context';
import { createMockCheckpointBatchEntry } from '../test-utils/factories/create-mock-checkpoint-batch-entry';
import { createMockLatestActivityProgress } from '../test-utils/factories/create-mock-latest-activity-progress';
import { createMockNodeSeed } from '../test-utils/factories/create-mock-node-seed';
import { writeOwedStart } from './write-owed-start';

async function setupTest() {
  const seed = createMockNodeSeed({ avatarID: 'avatar_1', nodeID: '0_0' });

  await writeNodeSeeds('avatar_1', [seed]);
  await writeStartStamps({ keyVersion: 1, secretRef: 'worldmap', secretVersion: 1 });

  return {
    context: createStubWorkerContext({
      bundledEngineHash: 'engine_hash_1',
      failureAction: ActivityFailureAction.Abort,
    }),
  };
}

test('it saves the next fight, dated from the end of the last one', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({
    avatarID: 'avatar_1',
    id: 'act_ended',
    scopeID: '0_0',
    status: 'stopped',
  });

  const progress = createMockLatestActivityProgress({ activity, appendedHead: 4 });
  const ending = createMockCheckpointBatchEntry({ payload: { type: 'completed' }, version: 4 });

  await writeQueuedCheckpoint('act_ended', ending, undefined, 9000);

  await expect(writeOwedStart(ctx.context, progress)).resolves.toBeTrue();

  await expect(readAllActivityStarts()).resolves.toMatchObject([
    {
      buildSnapshot: progress.optimisticBuild,
      createdAt: new Date(9000),
      playedAt: new Date(9000),
      predecessorActivityID: 'act_ended',
      scopeID: '0_0',
      startedAt: new Date(9000),
    },
  ]);
});

test('it saves nothing after a loss that ends the play, and forgets the loss', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({
    avatarID: 'avatar_1',
    id: 'act_ended',
    scopeID: '0_0',
    status: 'stopped',
  });

  const progress = createMockLatestActivityProgress({ activity, appendedHead: 4 });
  const ending = createMockCheckpointBatchEntry({ payload: { type: 'failed' }, version: 4 });

  await writeQueuedCheckpoint('act_ended', ending, undefined, 9000);

  await expect(writeOwedStart(ctx.context, progress)).resolves.toBeFalse();
  await expect(readAllActivityStarts()).resolves.toStrictEqual([]);
  await expect(readLastPlayed()).resolves.toBeUndefined();
});

test('it saves nothing when the last play did not end the fight', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({
    avatarID: 'avatar_1',
    id: 'act_ended',
    scopeID: '0_0',
    status: 'stopped',
  });

  const progress = createMockLatestActivityProgress({ activity, appendedHead: 4 });
  const entry = createMockCheckpointBatchEntry({ payload: { type: 'progress' }, version: 4 });

  await writeQueuedCheckpoint('act_ended', entry, undefined, 9000);

  await expect(writeOwedStart(ctx.context, progress)).resolves.toBeFalse();
  await expect(readAllActivityStarts()).resolves.toStrictEqual([]);
});

test('it saves nothing when the server holds a later fight', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({
    avatarID: 'avatar_1',
    id: 'act_later',
    scopeID: '0_0',
    status: 'stopped',
  });

  const progress = createMockLatestActivityProgress({ activity, appendedHead: 4 });
  const ending = createMockCheckpointBatchEntry({ payload: { type: 'completed' }, version: 4 });

  await writeQueuedCheckpoint('act_ended', ending, undefined, 9000);

  await expect(writeOwedStart(ctx.context, progress)).resolves.toBeFalse();
  await expect(readAllActivityStarts()).resolves.toStrictEqual([]);
});

test('it saves nothing when the player stops while the next fight is being prepared', async () => {
  const ctx = await setupTest();

  const outbox = ctx.context.getOutbox();

  const activity = createMockActivityData({
    avatarID: 'avatar_1',
    id: 'act_ended',
    scopeID: '0_0',
    status: 'stopped',
  });

  const progress = createMockLatestActivityProgress({ activity, appendedHead: 4 });
  const ending = createMockCheckpointBatchEntry({ payload: { type: 'completed' }, version: 4 });

  await writeQueuedCheckpoint('act_ended', ending, undefined, 9000);

  const isSaved = await writeOwedStart(
    {
      ...ctx.context,
      getOutbox: () => ({
        ...outbox,
        readStartStamps: async () => {
          await writePendingStopIntent({ activityID: 'act_ended', avatarID: 'avatar_1' });

          return outbox.readStartStamps();
        },
      }),
    },
    progress,
  );

  expect(isSaved).toBeFalse();

  await expect(readAllActivityStarts()).resolves.toStrictEqual([]);
});
