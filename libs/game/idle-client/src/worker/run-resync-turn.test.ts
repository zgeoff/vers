import { expect, mock, onTestFinished, test } from 'bun:test';
import type { ErrorEvent } from '@sentry/browser';
import { OFFLINE_PROGRESS_CAP_MS } from '@vers/contract-activity';
import { createMockActivityData } from '@vers/contract-activity/test-utils';
import { createMockEncounterContent } from '@vers/game-utils/test-utils';
import type { ActivityCheckpoint } from '@vers/idle-core';
import {
  ActivityFailureAction,
  SIMULATION_TIMESTEP_MS,
  buildSimulationInput,
  createSimulation,
  runAttempt,
} from '@vers/idle-core';
import { createAuthedServiceClient, createViewer } from '@vers/mock-services';
import { mockActivityService } from '@vers/mock-services/activity';
import * as db from '@vers/mock-services/db';
import { waitFor } from '@zgeoff/testing';
import { HttpResponse } from 'msw';
import invariant from 'tiny-invariant';
import { network } from '../mocks/network';
import type { CheckpointSubmitter } from '../submission/create-checkpoint-submitter';
import { createCheckpointSubmitter } from '../submission/create-checkpoint-submitter';
import { createIndexedDBOutbox } from '../submission/create-indexeddb-outbox';
import { readFailureActionCache } from '../submission/read-failure-action-cache';
import { readLastStartedActivity } from '../submission/read-last-started-activity';
import { readNodeSeed } from '../submission/read-node-seed';
import { readPendingStopIntents } from '../submission/read-pending-stop-intents';
import { readQueuedCheckpoints } from '../submission/read-queued-checkpoints';
import { removeActivityStart } from '../submission/remove-activity-start';
import type { ActivityServiceClient } from '../submission/types';
import { writeFailureActionCache } from '../submission/write-failure-action-cache';
import { writeLastStartedActivity } from '../submission/write-last-started-activity';
import { writeMintedActivityStart } from '../submission/write-minted-activity-start';
import { writeNodeSeeds } from '../submission/write-node-seeds';
import { writePendingStopIntent } from '../submission/write-pending-stop-intent';
import { writeQueuedCheckpoint } from '../submission/write-queued-checkpoint';
import { createStubSubmitter } from '../test-utils/create-stub-submitter';
import { createStubWorkerContext } from '../test-utils/create-stub-worker-context';
import { createMockCheckpointBatchEntry } from '../test-utils/factories/create-mock-checkpoint-batch-entry';
import { createMockNodeSeed } from '../test-utils/factories/create-mock-node-seed';
import { createMockStartedCheckpoint } from '../test-utils/factories/create-mock-started-checkpoint';
import { WorkerMessageType } from '../types';
import { runResyncTurn } from './run-resync-turn';
import { sentryHandle } from './sentry-handle';
import { startErrorReporting } from './start-error-reporting';
import type { WorkerContext } from './types';
import type { WorkerMessage } from './worker-to-client-message-schema';

interface SetupTestConfig {
  readonly failureAction?: ActivityFailureAction;
  readonly remainingBudgetMs?: number;
  readonly userID: string;
}

async function setupTest(config: Readonly<SetupTestConfig>) {
  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', config.userID);

  let capturedFlush: (() => Promise<void>) | undefined;

  const submitter = createCheckpointSubmitter({
    outbox: createIndexedDBOutbox(),
    client,
    onInvalid: mock<(activityID: string, reason: string) => void>(),
    scheduleFlush: (flush) => {
      capturedFlush = flush;
    },
  });

  const context = createStubWorkerContext({
    client,
    submitter,
    ...(config.failureAction === undefined ? {} : { failureAction: config.failureAction }),
    ...(config.remainingBudgetMs !== undefined && { remainingBudgetMs: config.remainingBudgetMs }),
  });

  const connection = {
    port: {
      postMessage: (message: WorkerMessage) => {
        context.broadcast(message);
      },
    },
    received: context.getBroadcasts(),
    waitForMessages: async (count: number) => {
      await waitFor(() => {
        expect(context.getBroadcasts().length).toBeGreaterThanOrEqual(count);
      });
    },
  };

  return { client, connection, context, flush: () => capturedFlush?.() ?? Promise.resolve() };
}

test('it broadcasts only the settled notice for an avatar with no activity history', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  // posted on the worker's own port after the handler settles, this arrives after anything the
  // handler broadcast on the same channel — a prefix of only the settled notice proves the resync
  // broadcast no catch-up status
  ctx.connection.port.postMessage({ type: WorkerMessageType.WriterReady });

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
    { type: WorkerMessageType.WriterReady },
  ]);

  expect(ctx.context.getSimulation().activity).toBeNull();
});

test('it broadcasts capped and installs no simulation for a capped activity', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  await db.activityCollection.create({
    appendedHead: 5,
    avatarID: viewer.avatar.id,
    status: 'capped',
    verifiedHead: 3,
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    { status: { kind: 'capped' }, type: WorkerMessageType.ResyncStatus },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(ctx.context.getSimulation().activity).toBeNull();
});

test('it delivers a queued row for the resync-determined latest activity rather than sweeping it, while sweeping every other activity', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
  });

  await writeQueuedCheckpoint(activity.id, createMockCheckpointBatchEntry({ version: 1 }));

  await writeQueuedCheckpoint(
    'stray-unrelated-activity',
    createMockCheckpointBatchEntry({ version: 1 }),
  );

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  const landed = db.checkpointCollection.findMany((query) =>
    query.where({ activityID: activity.id }),
  );

  expect(landed).toHaveLength(1);

  const remainingQueue = await readQueuedCheckpoints(activity.id);
  const sweptQueue = await readQueuedCheckpoints('stray-unrelated-activity');

  expect(remainingQueue).toStrictEqual([]);
  expect(sweptQueue).toStrictEqual([]);
});

test('it sweeps every queued checkpoint when the avatar has no activity history', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  await writeQueuedCheckpoint(
    'stray-no-activity-activity',
    createMockCheckpointBatchEntry({ version: 1 }),
  );

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  const swept = await readQueuedCheckpoints('stray-no-activity-activity');

  expect(swept).toStrictEqual([]);
});

test('it keeps the queued rows of an activity that went live while the resync was running', async () => {
  const viewer = await createViewer();

  await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  let releaseHeldFlush: (() => void) | undefined;

  const heldFlush = new Promise<void>((resolve) => {
    releaseHeldFlush = resolve;
  });

  const context = createStubWorkerContext({
    client,
    submitter: {
      flushHeld: () => heldFlush,
      flushNow: () => Promise.resolve(),
      registerActivity: () => Promise.resolve(),
      submit: () => Promise.resolve(undefined),
      collectActivityStates: () => [],
      isEvicted: () => false,
      removeEviction: () => {},
      removeRegistrations: () => {},
    },
  });

  const freshActivity = createMockActivityData({ id: 'fresh-live-activity' });

  await writeQueuedCheckpoint(freshActivity.id, createMockCheckpointBatchEntry({ version: 1 }));

  await writeQueuedCheckpoint(
    'stray-mid-resync-activity',
    createMockCheckpointBatchEntry({ version: 1 }),
  );

  const handled = runResyncTurn(context, viewer.avatar.id, false);

  const input = buildSimulationInput(
    createMockEncounterContent({ contentVersion: '2' }),
    freshActivity,
  );

  const simulation = createSimulation();

  simulation.startActivity(input.avatar, input.activity);
  context.setSimulation(simulation);
  releaseHeldFlush?.();

  await handled;

  const kept = await readQueuedCheckpoints(freshActivity.id);
  const swept = await readQueuedCheckpoints('stray-mid-resync-activity');

  expect(kept).toHaveLength(1);
  expect(swept).toStrictEqual([]);
});

test('it flushes a held checkpoint for a previously tracked, no-longer-latest activity before sweeping it', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const staleActivity = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    startedAt: new Date(Date.now() - 60_000),
  });

  await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
  });

  const track = mock<(input: unknown) => void>();

  network.use(
    mockActivityService.trackActivityProgress.handler((opts) => {
      track(opts.input);

      if (track.mock.calls.length === 1) {
        return HttpResponse.error();
      }

      return { appendedHead: 1 };
    }),
  );

  await ctx.context.getSubmitter().registerActivity({
    activityID: staleActivity.id,
    appendedHead: 0,
    lastHash: staleActivity.lastHash,
    startChainIndex: staleActivity.startChainIndex,
  });

  await ctx.context.getSubmitter().submit(staleActivity.id, createMockStartedCheckpoint());
  await ctx.flush();

  const heldRows = await readQueuedCheckpoints(staleActivity.id);

  expect(heldRows).toHaveLength(1);
  expect(track).toHaveBeenCalledOnce();

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  expect(track).toHaveBeenCalledTimes(2);

  const remaining = await readQueuedCheckpoints(staleActivity.id);

  expect(remaining).toStrictEqual([]);
});

test('it reconstructs and installs a live simulation mid-stream, registering from the recovered cursor', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    startedAt: new Date(Date.now() - 2000),
  });

  const input = buildSimulationInput(createMockEncounterContent({ contentVersion: '2' }), activity);

  const attempt = await runAttempt(input.activity, input.avatar, { maxDurationMs: 120_000 });

  expect(attempt.checkpoints.length).toBeGreaterThan(1);

  const appendedHead = attempt.checkpoints.length - 1;
  const lastConfirmed = attempt.checkpoints[appendedHead - 1];

  invariant(
    lastConfirmed !== undefined,
    'expected a confirmed checkpoint short of the full stream',
  );

  await db.activityCollection.update(activity, {
    data(record) {
      record.appendedHead = appendedHead;
    },
    strict: true,
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  // posted on the worker's own port after the handler settles, this arrives after anything the
  // handler broadcast on the same channel — a prefix of only the settled notice proves the resync
  // broadcast no catch-up status
  ctx.connection.port.postMessage({ type: WorkerMessageType.WriterReady });

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    {
      avatarID: viewer.avatar.id,
      liveRun: {
        avatarID: viewer.avatar.id,
        id: activity.id,
        scopeID: activity.scopeID,
        scopeType: activity.scopeType,
      },
      state: ctx.context.getSimulation().getSnapshot(),
      type: WorkerMessageType.ResyncSettled,
    },
    { type: WorkerMessageType.WriterReady },
  ]);

  const simulation = ctx.context.getSimulation();

  expect(simulation.activity?.id).toBe(activity.id);

  let checkpoint: ActivityCheckpoint | null = null;

  while (checkpoint === null) {
    checkpoint = simulation.run(SIMULATION_TIMESTEP_MS);
  }

  await ctx.context.getSubmitter().submit(activity.id, checkpoint);
  await ctx.flush();

  const landed = db.checkpointCollection.findMany((query) =>
    query.where({ activityID: activity.id }),
  );

  expect(landed.map((row) => row.payload.seed)).toStrictEqual([lastConfirmed.nextSeed]);
});

test('it reports a divergence fault, broadcasts the dead stream, and skips registration', async () => {
  const previousHandle = sentryHandle.current;
  const recorded: Array<Readonly<ErrorEvent>> = [];

  onTestFinished(() => {
    sentryHandle.current = previousHandle;
  });

  await startErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    startedAt: new Date(Date.now() - 2000),
  });

  const input = buildSimulationInput(createMockEncounterContent({ contentVersion: '2' }), activity);

  const attempt = await runAttempt(input.activity, input.avatar, { maxDurationMs: 120_000 });

  // a confirmed head beyond anything the activity's own stream produced is unreachable by
  // reconstruction, forcing the divergence path
  await db.activityCollection.update(activity, {
    data(record) {
      record.appendedHead = attempt.checkpoints.length + 5;
    },
    strict: true,
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(3);

  expect(ctx.connection.received).toStrictEqual([
    { activityID: activity.id, type: WorkerMessageType.CheckpointStreamInvalid },
    {
      status: { avatarID: viewer.avatar.id, kind: 'unreconstructed' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(recorded).toHaveLength(1);
  expect(recorded[0]?.tags).toMatchObject({ site: 'checkpoint-stream' });
  expect(ctx.context.getSimulation().activity).toBeNull();
});

test('it fast-forwards a short gap, broadcasts progress and final tallies, and installs a registered live sim on the final active row', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  // this seed's placeholder encounter completes in exactly 60s of simulated time; a 63s gap leaves
  // under 3s for the next continuation, too little to reach a terminal checkpoint, so it is the
  // fast-forward's unregistered final row regardless of its own seed
  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    seed: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa6072',
    startedAt: new Date(Date.now() - 63_000),
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(4);

  const minted = db.activityCollection.findFirst((query) =>
    query.where({ avatarID: viewer.avatar.id, status: 'active' }),
  );

  invariant(minted !== undefined, 'expected the fast-forward to mint an active continuation');

  expect(ctx.connection.received).toStrictEqual([
    {
      status: { attempts: 0, kind: 'fast-forwarding', levelUps: 0 },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      status: { attempts: 1, kind: 'fast-forwarding', levelUps: 1 },
      type: WorkerMessageType.ResyncStatus,
    },
    { status: { attempts: 1, kind: 'done', levelUps: 1 }, type: WorkerMessageType.ResyncStatus },
    {
      avatarID: viewer.avatar.id,
      liveRun: {
        avatarID: viewer.avatar.id,
        id: minted.id,
        scopeID: minted.scopeID,
        scopeType: minted.scopeType,
      },
      state: ctx.context.getSimulation().getSnapshot(),
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(minted.id).not.toBe(activity.id);

  const simulation = ctx.context.getSimulation();

  expect(simulation.activity?.id).toBe(minted.id);

  let checkpoint: ActivityCheckpoint | null = null;

  while (checkpoint === null) {
    checkpoint = simulation.run(SIMULATION_TIMESTEP_MS);
  }

  // the submitter silently drops an unregistered activity's checkpoint, so a landed one shows the
  // registration happened
  await ctx.context.getSubmitter().submit(minted.id, checkpoint);
  await ctx.flush();

  const landed = db.checkpointCollection.findMany((query) =>
    query.where({ activityID: minted.id }),
  );

  expect(landed).toHaveLength(1);
});

test('it reconstructs a fast-forward report left mid-stream and registers from its recovered cursor', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  // this seed's placeholder encounter completes in exactly 60s with one confirmed checkpoint at
  // its head; a 20s gap picks the fast-forward plan but falls short of the 60s tail, so the budget
  // check bails before any continuation and reports the row the resync started from
  const activity = await db.activityCollection.create({
    appendedHead: 1,
    avatarID: viewer.avatar.id,
    seed: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa6072',
    startedAt: new Date(Date.now() - 20_000),
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(3);

  expect(ctx.connection.received).toStrictEqual([
    {
      status: { attempts: 0, kind: 'fast-forwarding', levelUps: 0 },
      type: WorkerMessageType.ResyncStatus,
    },
    { status: { attempts: 0, kind: 'done', levelUps: 0 }, type: WorkerMessageType.ResyncStatus },
    {
      avatarID: viewer.avatar.id,
      liveRun: {
        avatarID: viewer.avatar.id,
        id: activity.id,
        scopeID: activity.scopeID,
        scopeType: activity.scopeType,
      },
      state: ctx.context.getSimulation().getSnapshot(),
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  const simulation = ctx.context.getSimulation();

  expect(simulation.activity?.id).toBe(activity.id);

  let checkpoint: ActivityCheckpoint | null = null;

  while (checkpoint === null) {
    checkpoint = simulation.run(SIMULATION_TIMESTEP_MS);
  }

  await ctx.context.getSubmitter().submit(activity.id, checkpoint);
  await ctx.flush();

  const landed = db.checkpointCollection.findMany((query) =>
    query.where({ activityID: activity.id }),
  );

  expect(landed.map((row) => row.payload.seed)).toMatchInlineSnapshot(`
    [
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaa6072",
    ]
  `);
});

test('it attaches a fresh login live without broadcasting any catch-up status', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  // posted on the worker's own port after the handler settles, this arrives after anything the
  // handler broadcast on the same channel — a prefix of only the settled notice proves the resync
  // broadcast no catch-up status
  ctx.connection.port.postMessage({ type: WorkerMessageType.WriterReady });

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    {
      avatarID: viewer.avatar.id,
      liveRun: {
        avatarID: viewer.avatar.id,
        id: activity.id,
        scopeID: activity.scopeID,
        scopeType: activity.scopeType,
      },
      state: ctx.context.getSimulation().getSnapshot(),
      type: WorkerMessageType.ResyncSettled,
    },
    { type: WorkerMessageType.WriterReady },
  ]);

  const simulation = ctx.context.getSimulation();

  expect(simulation.activity?.id).toBe(activity.id);
});

test('it adopts a server-persisted retry preference during resync, caching and broadcasting the change', async () => {
  const viewer = await createViewer({ avatar: { failureAction: 'retry' } });
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    { failureAction: ActivityFailureAction.Retry, type: WorkerMessageType.FailureActionStatus },
    {
      avatarID: viewer.avatar.id,
      liveRun: {
        avatarID: viewer.avatar.id,
        id: activity.id,
        scopeID: activity.scopeID,
        scopeType: activity.scopeType,
      },
      state: ctx.context.getSimulation().getSnapshot(),
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(ctx.context.getFailureAction()).toBe(ActivityFailureAction.Retry);

  const cached = await readFailureActionCache();

  expect(cached).toStrictEqual({
    avatarID: viewer.avatar.id,
    dirty: false,
    failureAction: ActivityFailureAction.Retry,
  });
});

test('it flushes a dirty local failure action to the server during resync, clearing dirty on success', async () => {
  const viewer = await createViewer();

  const ctx = await setupTest({
    failureAction: ActivityFailureAction.Retry,
    userID: viewer.user.id,
  });

  ctx.context.setFailureActionDirty(true);

  // the record's avatar is what lets the resync flush the dirty value rather than adopt the
  // server's
  await writeFailureActionCache({
    avatarID: viewer.avatar.id,
    dirty: true,
    failureAction: ActivityFailureAction.Retry,
  });

  await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  expect(ctx.context.isFailureActionDirty()).toBeFalse();

  const cached = await readFailureActionCache();

  expect(cached).toStrictEqual({
    avatarID: viewer.avatar.id,
    dirty: false,
    failureAction: ActivityFailureAction.Retry,
  });

  const updatedAvatar = db.avatarCollection.findFirst((query) =>
    query.where({ id: viewer.avatar.id }),
  );

  invariant(updatedAvatar !== undefined, 'expected the seeded avatar to still exist');

  expect(updatedAvatar.failureAction).toBe('retry');
});

test('it keeps the dirty flag when the resync push to the server fails', async () => {
  const viewer = await createViewer();

  const ctx = await setupTest({
    failureAction: ActivityFailureAction.Retry,
    userID: viewer.user.id,
  });

  ctx.context.setFailureActionDirty(true);

  await writeFailureActionCache({
    avatarID: viewer.avatar.id,
    dirty: true,
    failureAction: ActivityFailureAction.Retry,
  });

  network.use(
    mockActivityService.updateFailureAction.handler(() => {
      throw new Error('unreachable service');
    }),
  );

  await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
  });

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  expect(ctx.context.isFailureActionDirty()).toBeTrue();
  expect(ctx.context.getFailureAction()).toBe(ActivityFailureAction.Retry);

  const cached = await readFailureActionCache();

  expect(cached).toStrictEqual({
    avatarID: viewer.avatar.id,
    dirty: true,
    failureAction: ActivityFailureAction.Retry,
  });
});

test('it stops back an attach-live row when a stop lands during its registration', async () => {
  const viewer = await createViewer();

  const row = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
    status: 'active',
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  // the registration is the last await before the install boundary, so the stop must land there
  const contextHolder: { current?: WorkerContext } = {};

  const submitter: CheckpointSubmitter = {
    ...createStubSubmitter(),
    registerActivity: mock(() => {
      contextHolder.current?.advanceStopScope();

      return Promise.resolve();
    }),
  };

  const context = createStubWorkerContext({ client, submitter });

  contextHolder.current = context;

  await runResyncTurn(context, viewer.avatar.id, false);

  expect(context.getSimulation().activity).toBeNull();

  const stoppedBack = db.activityCollection.findFirst((query) => query.where({ id: row.id }));

  invariant(stoppedBack !== undefined, 'expected the targeted row to survive');

  expect(stoppedBack.status).toBe('stopped');
});

test('it reports a fault to the error backend and broadcasts an unreconstructed status when the boot resync fails outright', async () => {
  const previousHandle = sentryHandle.current;
  const recorded: Array<Readonly<ErrorEvent>> = [];

  onTestFinished(() => {
    sentryHandle.current = previousHandle;
  });

  await startErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  const context = createStubWorkerContext({
    submitter: {
      flushHeld: () => Promise.reject(new Error('held flush exploded')),
      flushNow: () => Promise.resolve(),
      registerActivity: () => Promise.resolve(),
      submit: () => Promise.resolve(undefined),
      collectActivityStates: () => [],
      isEvicted: () => false,
      removeEviction: () => {},
      removeRegistrations: () => {},
    },
  });

  await runResyncTurn(context, 'avatar-with-held-tail', false);

  // posted on the worker's own port after the handler settles, this arrives after anything the
  // handler broadcast on the same channel — a single failed status and the settled notice ahead of
  // it prove nothing else rode along
  context.broadcast({ type: WorkerMessageType.WriterReady });

  await waitFor(() => {
    expect(context.getBroadcasts().length).toBeGreaterThanOrEqual(3);
  });

  expect(context.getBroadcasts()).toStrictEqual([
    {
      status: { avatarID: 'avatar-with-held-tail', kind: 'unreconstructed' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: 'avatar-with-held-tail',
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
    { type: WorkerMessageType.WriterReady },
  ]);

  await waitFor(() => {
    expect(recorded).toHaveLength(1);
  });

  expect(recorded[0]?.tags).toMatchObject({ site: 'resync' });

  await runResyncTurn(context, 'avatar-with-held-tail', false);

  await waitFor(() => {
    expect(context.getBroadcasts().length).toBeGreaterThanOrEqual(5);
  });

  expect(context.getBroadcasts()).toStrictEqual([
    {
      status: { avatarID: 'avatar-with-held-tail', kind: 'unreconstructed' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: 'avatar-with-held-tail',
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
    { type: WorkerMessageType.WriterReady },
    {
      status: { avatarID: 'avatar-with-held-tail', kind: 'unreconstructed' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: 'avatar-with-held-tail',
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);
});

test('it broadcasts session-expired without a fault report when the session is no longer valid', async () => {
  const previousHandle = sentryHandle.current;
  const recorded: Array<Readonly<ErrorEvent>> = [];

  onTestFinished(() => {
    sentryHandle.current = previousHandle;
  });

  await startErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  network.use(
    mockActivityService.getLatestActivityProgress.handler((opts) => {
      throw opts.errors.UNAUTHORIZED({ data: { reason: 'expired-session' } });
    }),
  );

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    {
      status: { avatarID: viewer.avatar.id, kind: 'session-expired' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(recorded).toStrictEqual([]);

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(4);

  expect(ctx.connection.received).toStrictEqual([
    {
      status: { avatarID: viewer.avatar.id, kind: 'session-expired' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
    {
      status: { avatarID: viewer.avatar.id, kind: 'session-expired' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);
});

test('it fails the resync as unreconstructed while a raised stop is undelivered on a cold worker', async () => {
  network.use(mockActivityService.stopActivity.handler(() => HttpResponse.error()));

  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  await db.activityCollection.create({ avatarID: viewer.avatar.id, status: 'active' });

  await writePendingStopIntent({ activityID: 'activity_stopped', avatarID: viewer.avatar.id });
  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    {
      status: { avatarID: viewer.avatar.id, kind: 'unreconstructed' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(ctx.context.getSimulation().activity).toBeNull();

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([
    {
      activityID: 'activity_stopped',
      avatarID: viewer.avatar.id,
    },
  ]);
});

test('it delivers the held stop before planning, leaving the stopped run cleared', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });
  const row = await db.activityCollection.create({ avatarID: viewer.avatar.id, status: 'active' });

  await writePendingStopIntent({ activityID: row.id, avatarID: viewer.avatar.id });
  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  const stopped = db.activityCollection.findFirst((query) => query.where({ id: row.id }));

  invariant(stopped !== undefined, 'expected the targeted row to survive');

  expect(stopped.status).toBe('stopped');

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);
  expect(ctx.context.getSimulation().activity).toBeNull();
});

test('it abandons the install when a stop lands mid-resync', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });
  const row = await db.activityCollection.create({ avatarID: viewer.avatar.id, status: 'active' });

  network.use(
    mockActivityService.getLatestActivityProgress.handler(() => {
      ctx.context.advanceStopScope();

      return {
        activity: row,
        anchor: null,
        appendedHead: 0,
        failureAction: 'abort' as const,
        isWriter: true,
        optimisticBuild: { level: 1, xp: 0 },
        serverTime: new Date(),
        simBudgetMs: OFFLINE_PROGRESS_CAP_MS,
        verifiedHead: 0,
      };
    }),
  );

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  expect(ctx.context.getSimulation().activity).toBeNull();
  expect(ctx.context.getActivity()).toBeNull();
});

test('it settles silently, broadcasting neither a failed status nor a fault, when a stop aborts the in-flight progress fetch', async () => {
  const previousHandle = sentryHandle.current;
  const recorded: Array<Readonly<ErrorEvent>> = [];

  onTestFinished(() => {
    sentryHandle.current = previousHandle;
  });

  await startErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  await db.activityCollection.create({ avatarID: viewer.avatar.id, status: 'active' });

  const track = mock<() => void>();

  network.use(
    mockActivityService.getLatestActivityProgress.handler(() => {
      track();

      ctx.context.advanceStopScope();

      return new Promise(() => {});
    }),
  );

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  expect(ctx.context.getSimulation().activity).toBeNull();
  expect(ctx.connection.received).toStrictEqual([]);
  expect(recorded).toStrictEqual([]);
  expect(track).toHaveBeenCalledOnce();

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  expect(track).toHaveBeenCalledTimes(2);
});

test('it broadcasts the displacement and clears a live sim the writer was taken from', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    appendedAt: new Date(Date.now() - 2000),
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    status: 'active',
    verifiedHead: 0,
  });

  const input = buildSimulationInput(createMockEncounterContent({ contentVersion: '2' }), activity);
  const simulation = createSimulation();

  simulation.startActivity(input.avatar, input.activity);
  ctx.context.setSimulation(simulation);
  ctx.context.setActivity(activity);

  network.use(
    mockActivityService.getLatestActivityProgress.handler(() => ({
      activity,
      anchor: null,
      appendedHead: 0,
      failureAction: 'abort' as const,
      isWriter: false,
      optimisticBuild: { level: 1, xp: 0 },
      serverTime: new Date(),
      simBudgetMs: OFFLINE_PROGRESS_CAP_MS,
      verifiedHead: 0,
    })),
  );

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    { activityID: activity.id, type: WorkerMessageType.WriterDisplaced },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(ctx.context.getActivity()).toBeNull();
  expect(ctx.context.getWriterDisplacedActivityID()).toBe(activity.id);
});

test('it holds a claiming request behind an in-flight resync and claims once it settles', async () => {
  const viewer = await createViewer();

  const activity = await db.activityCollection.create({
    appendedAt: new Date(Date.now() - 2000),
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    status: 'active',
    verifiedHead: 0,
  });

  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  let releaseHeldFlush: (() => void) | undefined;

  const heldFlush = new Promise<void>((resolve) => {
    releaseHeldFlush = resolve;
  });

  const context = createStubWorkerContext({
    client,
    submitter: {
      flushHeld: () => heldFlush,
      flushNow: () => Promise.resolve(),
      registerActivity: () => Promise.resolve(),
      submit: () => Promise.resolve(undefined),
      collectActivityStates: () => [],
      isEvicted: () => false,
      removeEviction: () => {},
      removeRegistrations: () => {},
    },
  });

  const resume = mock<(input: unknown) => void>();

  network.use(
    mockActivityService.getLatestActivityProgress.handler(() => ({
      activity,
      anchor: null,
      appendedHead: 0,
      failureAction: 'abort' as const,
      isWriter: false,
      optimisticBuild: { level: 1, xp: 0 },
      serverTime: new Date(),
      simBudgetMs: OFFLINE_PROGRESS_CAP_MS,
      verifiedHead: 0,
    })),
    mockActivityService.resumeActivity.handler((opts) => {
      resume(opts.input);

      return activity;
    }),
  );

  context.setWriterDisplacedActivityID(activity.id);

  const first = runResyncTurn(context, viewer.avatar.id, false);

  await runResyncTurn(context, viewer.avatar.id, true);

  expect(resume).not.toHaveBeenCalled();
  releaseHeldFlush?.();

  await first;

  expect(resume).toHaveBeenCalledExactlyOnceWith({ activityID: activity.id });
  expect(context.getActivity()?.id).toBe(activity.id);
  expect(context.getWriterDisplacedActivityID()).toBeNull();

  await waitFor(() => {
    expect(context.getBroadcasts().length).toBeGreaterThanOrEqual(3);
  });

  expect(context.getBroadcasts()).toStrictEqual([
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
    { activityID: null, type: WorkerMessageType.WriterDisplaced },
    {
      avatarID: viewer.avatar.id,
      liveRun: {
        avatarID: viewer.avatar.id,
        id: activity.id,
        scopeID: activity.scopeID,
        scopeType: activity.scopeType,
      },
      state: context.getSimulation().getSnapshot(),
      type: WorkerMessageType.ResyncSettled,
    },
  ]);
});

test('it settles a mid-fast-forward displacement as active-elsewhere with the notice raised', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    seed: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa6072',
    startedAt: new Date(Date.now() - 63_000),
  });

  network.use(
    mockActivityService.advanceActivity.handler((opts) => {
      throw opts.errors.SESSION_EVICTED({
        data: { activityID: opts.input.activityID, appendedHead: opts.input.expectedHead },
      });
    }),
  );

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await ctx.connection.waitForMessages(5);

  expect(ctx.connection.received).toStrictEqual([
    {
      status: { attempts: 0, kind: 'fast-forwarding', levelUps: 0 },
      type: WorkerMessageType.ResyncStatus,
    },

    // the whole plan's optimistic tallies report the instant local planning completes, before the
    // rejected bulk request settles
    {
      status: { attempts: 1, kind: 'fast-forwarding', levelUps: 1 },
      type: WorkerMessageType.ResyncStatus,
    },
    { activityID: activity.id, type: WorkerMessageType.WriterDisplaced },
    {
      status: { activityID: activity.id, kind: 'active-elsewhere' },
      type: WorkerMessageType.ResyncStatus,
    },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(ctx.context.getSimulation().activity).toBeNull();
  expect(ctx.context.getWriterDisplacedActivityID()).toBe(activity.id);
});

test('it clears a moot displacement once the fetched run is no longer active', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    appendedHead: 3,
    avatarID: viewer.avatar.id,
    status: 'stopped',
    verifiedHead: 0,
  });

  ctx.context.setWriterDisplacedActivityID(activity.id);

  await runResyncTurn(ctx.context, viewer.avatar.id, true);

  await ctx.connection.waitForMessages(2);

  expect(ctx.connection.received).toStrictEqual([
    { activityID: null, type: WorkerMessageType.WriterDisplaced },
    {
      avatarID: viewer.avatar.id,
      state: { failureAction: ActivityFailureAction.Abort },
      type: WorkerMessageType.ResyncSettled,
    },
  ]);

  expect(ctx.context.getWriterDisplacedActivityID()).toBeNull();
  expect(ctx.context.getSubmitter().isEvicted(activity.id)).toBeFalse();
});

test('it resends only the checkpoints the server lacks after a reload', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    appendedHead: 2,
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
  });

  const sent: Array<ReadonlyArray<number>> = [];

  network.use(
    mockActivityService.trackActivityProgress.handler((opts) => {
      sent.push(opts.input.checkpoints.map((checkpoint) => checkpoint.version));

      return { appendedHead: 3 };
    }),
  );

  await writeQueuedCheckpoint(activity.id, createMockCheckpointBatchEntry({ version: 1 }));
  await writeQueuedCheckpoint(activity.id, createMockCheckpointBatchEntry({ version: 2 }));
  await writeQueuedCheckpoint(activity.id, createMockCheckpointBatchEntry({ version: 3 }));
  await runResyncTurn(ctx.context, viewer.avatar.id, true);

  expect(sent).toStrictEqual([[3]]);
});

test('it keeps the checkpoints of a fight whose start is still waiting', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const ended = await db.activityCollection.create({
    avatarID: viewer.avatar.id,
    startedAt: new Date(),
    status: 'stopped',
  });

  const waiting = createMockActivityData({
    avatarID: viewer.avatar.id,
    id: 'act_waiting',
    predecessorActivityID: ended.id,
    startKey: 'start_waiting',
  });

  // the server defers the start, so its play has to outlive this resync
  network.use(
    mockActivityService.advanceActivity.handler((opts) => {
      throw opts.errors.CONFLICT({
        data: {
          activityID: waiting.id,
          appendedHead: 0,
          avatarID: viewer.avatar.id,
          reason: 'active-run-exists',
        },
      });
    }),
  );

  await writeMintedActivityStart(waiting);
  await writeQueuedCheckpoint(waiting.id, createMockCheckpointBatchEntry({ version: 1 }));
  await runResyncTurn(ctx.context, viewer.avatar.id, true);

  const kept = await readQueuedCheckpoints(waiting.id);

  expect(kept).toHaveLength(1);
});

test('it moves the cached place on after a catch-up', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  // this seed's fight ends after 60 s, so a 63 s gap finishes it and starts the next one
  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    seed: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa6072',
    startedAt: new Date(Date.now() - 63_000),
  });

  await writeNodeSeeds(viewer.avatar.id, [
    createMockNodeSeed({
      anchor: { chainIndex: activity.startChainIndex, nextSeed: activity.seed },
      nodeID: activity.scopeID,
    }),
  ]);

  await runResyncTurn(ctx.context, viewer.avatar.id, true);

  const next = db.activityCollection.findFirst((query) =>
    query.where({ avatarID: viewer.avatar.id, status: 'active' }),
  );

  const cached = await readNodeSeed(viewer.avatar.id, activity.scopeID);

  invariant(next !== undefined, 'the catch-up leaves its last fight active');

  expect(next.id).not.toBe(activity.id);
  expect(cached?.anchor).toStrictEqual({ chainIndex: next.startChainIndex, nextSeed: next.seed });
});

test('it moves the cached place to a fight the server continued without the device hearing', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const activity = await db.activityCollection.create({
    appendedHead: 0,
    avatarID: viewer.avatar.id,
    startChainIndex: 12,
    startedAt: new Date(),
  });

  await writeNodeSeeds(viewer.avatar.id, [
    createMockNodeSeed({
      anchor: { chainIndex: 2, nextSeed: 'seed_behind' },
      nodeID: activity.scopeID,
    }),
  ]);

  await runResyncTurn(ctx.context, viewer.avatar.id, true);

  const cached = await readNodeSeed(viewer.avatar.id, activity.scopeID);

  expect(ctx.context.getActivity()?.id).toBe(activity.id);
  expect(cached?.anchor).toStrictEqual({ chainIndex: 12, nextSeed: activity.seed });
});

test('it forgets the last fight started when the server holds no fight for the avatar', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  await writeLastStartedActivity({ avatarID: viewer.avatar.id, lastActivityID: 'act_deleted' });
  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await expect(readLastStartedActivity(viewer.avatar.id)).resolves.toBeUndefined();
});

test('it keeps the last fight started when its start lands during a resync that found no fight', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  const start = createMockActivityData({ avatarID: viewer.avatar.id, id: 'act_first' });

  await writeMintedActivityStart(start);

  network.use(
    mockActivityService.getLatestActivityProgress.handler(async (opts) => {
      await removeActivityStart('act_first');

      throw opts.errors.NOT_FOUND({ data: {} });
    }),
  );

  await runResyncTurn(ctx.context, viewer.avatar.id, false);

  await expect(readLastStartedActivity(viewer.avatar.id)).resolves.toStrictEqual({
    avatarID: viewer.avatar.id,
    lastActivityID: 'act_first',
  });
});
