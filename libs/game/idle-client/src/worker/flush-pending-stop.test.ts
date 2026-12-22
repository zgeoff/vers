import { expect, test } from 'bun:test';
import { createMockActivityData } from '@vers/contract-activity/test-utils';
import { createAuthedServiceClient, createViewer } from '@vers/mock-services';
import { mockActivityService } from '@vers/mock-services/activity';
import * as db from '@vers/mock-services/db';
import { HttpResponse } from 'msw';
import invariant from 'tiny-invariant';
import { network } from '../mocks/network';
import { createCheckpointSubmitter } from '../submission/create-checkpoint-submitter';
import { createIndexedDBOutbox } from '../submission/create-indexeddb-outbox';
import { readActivityStart } from '../submission/read-activity-start';
import { readLastStartedActivity } from '../submission/read-last-started-activity';
import { readPendingStopIntents } from '../submission/read-pending-stop-intents';
import { readQueuedCheckpoints } from '../submission/read-queued-checkpoints';
import type { ActivityServiceClient } from '../submission/types';
import { writeActivityStart } from '../submission/write-activity-start';
import { writeMintedActivityStart } from '../submission/write-minted-activity-start';
import { writePendingStopIntent } from '../submission/write-pending-stop-intent';
import { writeQueuedCheckpoint } from '../submission/write-queued-checkpoint';
import { createStubSubmitter } from '../test-utils/create-stub-submitter';
import { createStubWorkerContext } from '../test-utils/create-stub-worker-context';
import { createMockCheckpointBatchEntry } from '../test-utils/factories/create-mock-checkpoint-batch-entry';
import { flushPendingStop } from './flush-pending-stop';
import { ingestAndBroadcastActivityStart } from './ingest-and-broadcast-activity-start';

test('it reports none when no stop is held', async () => {
  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ submitter });

  const outcome = await flushPendingStop(context, 'avatar_1');

  expect(outcome).toBe('none');
  expect(submitter.flushNow).not.toHaveBeenCalled();
});

test('it flushes the queue, stops the row, and releases the intent', async () => {
  const viewer = await createViewer();

  const activity = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    status: 'active',
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ client, submitter });

  await writePendingStopIntent({ activityID: activity.id, avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);

  expect(outcome).toBe('delivered');
  expect(submitter.flushNow).toHaveBeenCalledExactlyOnceWith(activity.id);

  const row = db.activityCollection.findFirst((query) => query.where({ id: activity.id }));

  invariant(row !== undefined, 'expected the targeted row to survive');

  expect(row.status).toBe('stopped');

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);
});

test('it delivers the queue a worker before a reload left for the stopped row before it stops the row', async () => {
  const viewer = await createViewer();

  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    status: 'active',
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const submitter = createCheckpointSubmitter({
    outbox: createIndexedDBOutbox(),
    client,
    onInvalid: () => {},
  });

  const context = createStubWorkerContext({ client, submitter });

  await writeQueuedCheckpoint(
    activity.id,
    createMockCheckpointBatchEntry({ hash: 'hash_1', prevHash: activity.lastHash, version: 1 }),
  );

  await writeQueuedCheckpoint(
    activity.id,
    createMockCheckpointBatchEntry({ hash: 'hash_2', prevHash: 'hash_1', version: 2 }),
  );

  await writePendingStopIntent({ activityID: activity.id, avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);

  const row = db.activityCollection.findFirst((query) => query.where({ id: activity.id }));

  const remaining = await readQueuedCheckpoints(activity.id);

  invariant(row !== undefined, 'expected the stopped row to survive');

  expect(outcome).toBe('delivered');
  expect(row.appendedHead).toBe(2);
  expect(row.status).toBe('stopped');
  expect(remaining).toStrictEqual([]);
});

test('it delivers the run that ended offline before the stopped run it chained on, so the stopped run’s start lands and the stop goes through', async () => {
  const viewer = await createViewer({ avatar: { level: 1, xp: 0 } });

  const ended = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    scopeID: '0_0',
    scopeType: 'world_map_node',
    status: 'active',
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const submitter = createCheckpointSubmitter({
    outbox: createIndexedDBOutbox(),
    client,
    ingestActivityStart: (activityID) => ingestAndBroadcastActivityStart(context, activityID),
    onInvalid: () => {},
  });

  const context = createStubWorkerContext({ client, submitter });

  await writeQueuedCheckpoint(
    ended.id,
    createMockCheckpointBatchEntry({
      hash: 'hash_ended_1',
      payload: { chainIndex: 2, type: 'progress' },
      prevHash: ended.lastHash,
      version: 1,
    }),
  );

  await writeQueuedCheckpoint(
    ended.id,
    createMockCheckpointBatchEntry({
      hash: 'hash_ended_2',
      payload: {
        chainIndex: 3,
        nextSeed: 'seed_after_ended',
        rewards: { xp: 0 },
        type: 'completed',
      },
      prevHash: 'hash_ended_1',
      version: 2,
    }),
  );

  const stopped = createMockActivityData({
    avatarID: viewer.avatar.id,
    buildSnapshot: { level: 1, xp: 0 },
    id: 'act_stopped_after_ended',
    predecessorActivityID: ended.id,
    scopeID: '0_0',
    scopeType: 'world_map_node',
    seed: 'seed_after_ended',
    startChainIndex: 3,
    startKey: 'continue_ended',
  });

  await writeActivityStart(stopped);

  await writeQueuedCheckpoint(
    stopped.id,
    createMockCheckpointBatchEntry({
      hash: 'hash_stopped_1',
      payload: { chainIndex: 4, type: 'progress' },
      prevHash: stopped.startHash,
      version: 1,
    }),
  );

  await writePendingStopIntent({ activityID: stopped.id, avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);

  const endedRow = db.activityCollection.findFirst((query) => query.where({ id: ended.id }));
  const stoppedRow = db.activityCollection.findFirst((query) => query.where({ id: stopped.id }));

  expect(outcome).toBe('delivered');
  expect(endedRow).toMatchObject({ appendedHead: 2, status: 'stopped' });
  expect(stoppedRow).toMatchObject({ appendedHead: 1, status: 'stopped' });
});

test('it keeps the row open, the intent, and the queue when the queue a reload left cannot be delivered', async () => {
  network.use(mockActivityService.trackActivityProgress.handler(() => HttpResponse.error()));

  const viewer = await createViewer();

  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    status: 'active',
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const submitter = createCheckpointSubmitter({
    outbox: createIndexedDBOutbox(),
    client,
    onInvalid: () => {},
  });

  const context = createStubWorkerContext({ client, submitter });
  const queued = createMockCheckpointBatchEntry({ prevHash: activity.lastHash, version: 1 });

  await writeQueuedCheckpoint(activity.id, queued);
  await writePendingStopIntent({ activityID: activity.id, avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);

  const row = db.activityCollection.findFirst((query) => query.where({ id: activity.id }));

  const intents = await readPendingStopIntents();
  const remaining = await readQueuedCheckpoints(activity.id);

  expect(outcome).toBe('undelivered');
  expect(row?.status).toBe('active');
  expect(intents).toStrictEqual([{ activityID: activity.id, avatarID: viewer.avatar.id }]);
  expect(remaining).toStrictEqual([{ ...queued, activityID: activity.id }]);
});

test('it treats a missing row as delivered and releases the intent', async () => {
  const viewer = await createViewer();
  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const context = createStubWorkerContext({ client, submitter: createStubSubmitter() });

  await writePendingStopIntent({ activityID: 'activity_gone', avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);

  expect(outcome).toBe('delivered');

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);
});

test('it never touches a row other than the targeted one', async () => {
  const viewer = await createViewer();

  const ended = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    status: 'stopped',
  });

  const newer = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    status: 'active',
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const context = createStubWorkerContext({ client, submitter: createStubSubmitter() });

  await writePendingStopIntent({ activityID: ended.id, avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);

  expect(outcome).toBe('delivered');

  const survivor = db.activityCollection.findFirst((query) => query.where({ id: newer.id }));

  invariant(survivor !== undefined, 'expected the newer row to survive');

  expect(survivor.status).toBe('active');
});

test('it keeps the intent held on a transport failure', async () => {
  network.use(mockActivityService.stopActivity.handler(() => HttpResponse.error()));

  const context = createStubWorkerContext({ submitter: createStubSubmitter() });

  await writePendingStopIntent({ activityID: 'activity_1', avatarID: 'avatar_1' });

  const outcome = await flushPendingStop(context, 'avatar_1');

  expect(outcome).toBe('undelivered');

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([
    {
      activityID: 'activity_1',
      avatarID: 'avatar_1',
    },
  ]);
});

test('it keeps the intent held when the session is not recognized', async () => {
  const context = createStubWorkerContext({ submitter: createStubSubmitter() });

  await writePendingStopIntent({ activityID: 'activity_1', avatarID: 'avatar_1' });

  const outcome = await flushPendingStop(context, 'avatar_1');

  expect(outcome).toBe('undelivered');

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([
    {
      activityID: 'activity_1',
      avatarID: 'avatar_1',
    },
  ]);
});

test('it releases a stop another writer superseded, leaving the row active', async () => {
  const viewer = await createViewer();

  const activity = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    status: 'active',
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ client, submitter });

  network.use(
    mockActivityService.stopActivity.handler((opts) => {
      throw opts.errors.SESSION_EVICTED({ data: {} });
    }),
  );

  await writePendingStopIntent({ activityID: activity.id, avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);

  expect(outcome).toBe('delivered');

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);

  const row = db.activityCollection.findFirst((query) => query.where({ id: activity.id }));

  invariant(row !== undefined, 'expected the targeted row to survive');

  expect(row.status).toBe('active');
});

test('it removes the start of a fight stopped before its first checkpoint, so the next start names the fight before it', async () => {
  const viewer = await createViewer();
  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const context = createStubWorkerContext({ client, submitter: createStubSubmitter() });

  const start = createMockActivityData({
    avatarID: viewer.avatar.id,
    id: 'act_never_played',
    predecessorActivityID: 'act_played',
    startKey: 'start_never_played',
  });

  await writeMintedActivityStart(start);
  await writePendingStopIntent({ activityID: start.id, avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);
  const remaining = await readActivityStart(start.id);
  const lastStarted = await readLastStartedActivity(viewer.avatar.id);

  expect(outcome).toBe('delivered');
  expect(remaining).toBeUndefined();

  expect(lastStarted).toStrictEqual({
    avatarID: viewer.avatar.id,
    lastActivityID: 'act_played',
  });
});

test('it delivers the stops of one avatar while another avatar holds one that cannot be delivered', async () => {
  const viewer = await createViewer();

  const activity = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    status: 'active',
  });

  const context = createStubWorkerContext({ submitter: createStubSubmitter() });

  network.use(
    mockActivityService.stopActivity.handler((opts) =>
      opts.input.avatarID === viewer.avatar.id
        ? createMockActivityData({ id: activity.id })
        : HttpResponse.error(),
    ),
  );

  await writePendingStopIntent({ activityID: 'activity_stuck', avatarID: 'avatar_stuck' });
  await writePendingStopIntent({ activityID: activity.id, avatarID: viewer.avatar.id });

  const outcome = await flushPendingStop(context, viewer.avatar.id);
  const intents = await readPendingStopIntents();

  expect(outcome).toBe('undelivered');
  expect(intents).toStrictEqual([{ activityID: 'activity_stuck', avatarID: 'avatar_stuck' }]);
});

test('it keeps the stop of an account that is signed out, and sends nothing for it', async () => {
  const viewer = await createViewer();
  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ client, submitter });
  const intent = { activityID: 'activity_other', avatarID: 'avatar_other' };

  await writePendingStopIntent(intent);

  const outcome = await flushPendingStop(context, viewer.avatar.id);

  expect(outcome).toBe('undelivered');
  expect(submitter.flushNow).not.toHaveBeenCalled();

  await expect(readPendingStopIntents()).resolves.toStrictEqual([intent]);
});
