import { expect, test } from 'bun:test';
import { createMockActivityData } from '@vers/contract-activity/test-utils';
import { ActivityFailureAction, createSimulation } from '@vers/idle-core';
import { createMockActivityInput, createMockAvatarData } from '@vers/idle-core/test-utils';
import { createAuthedServiceClient, createViewer } from '@vers/mock-services';
import { mockActivityService } from '@vers/mock-services/activity';
import * as db from '@vers/mock-services/db';
import { HttpResponse } from 'msw';
import invariant from 'tiny-invariant';
import { network } from '../mocks/network';
import { buildContinuationStartKey } from '../submission/build-continuation-start-key';
import { readPendingStopIntents } from '../submission/read-pending-stop-intents';
import type { ActivityServiceClient } from '../submission/types';
import { createStubSubmitter } from '../test-utils/create-stub-submitter';
import { createStubWorkerContext } from '../test-utils/create-stub-worker-context';
import { WorkerMessageType } from '../types';
import { handleStopActivityMessage } from './handle-stop-activity-message';

async function setupTest() {
  const viewer = await createViewer();
  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const submitter = createStubSubmitter();

  return {
    context: createStubWorkerContext({ client, submitter }),
    simulation: createSimulation(),
    submitter,
    viewer,
  };
}

test('it halts the live simulation and clears the runtime', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({ avatarID: ctx.viewer.avatar.id });

  ctx.context.setSimulation(ctx.simulation);
  ctx.context.setActivity(activity);
  ctx.simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(ctx.context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(ctx.simulation.activity).toBeNull();
  expect(ctx.context.getActivity()).toBeNull();
});

test('it replaces the stopped simulation with a fresh empty one', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({ avatarID: ctx.viewer.avatar.id });

  ctx.context.setSimulation(ctx.simulation);
  ctx.context.setActivity(activity);
  ctx.simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(ctx.context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  const replacement = ctx.context.getSimulation();

  expect(replacement).not.toBe(ctx.simulation);

  expect(replacement.getSnapshot()).toStrictEqual({
    failureAction: ActivityFailureAction.Abort,
  });
});

test('it broadcasts a cleared snapshot to every connection', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({ avatarID: ctx.viewer.avatar.id });

  ctx.context.setSimulation(ctx.simulation);
  ctx.context.setActivity(activity);
  ctx.simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(ctx.context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(ctx.context.getBroadcasts()).toPartiallyContain({
    state: { failureAction: ActivityFailureAction.Abort },
    type: WorkerMessageType.SimulationUpdate,
  });
});

test('it resets the reward-slot ledger', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({ avatarID: ctx.viewer.avatar.id });

  ctx.context.setActivity(activity);
  ctx.context.recordRewardSlots(activity.id, { count: 2, version: 1 });

  await handleStopActivityMessage(ctx.context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(ctx.context.getRewardSlotLedger()).toStrictEqual({ activityID: null, entries: [] });
});

test('it aborts a signal captured before the stop, leaving one captured after unaffected', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({ avatarID: ctx.viewer.avatar.id });

  ctx.context.setActivity(activity);

  const beforeStop = ctx.context.getStopSignal();

  await handleStopActivityMessage(ctx.context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(beforeStop.aborted).toBeTrue();
  expect(ctx.context.getStopSignal().aborted).toBeFalse();
});

test('it delivers the targeted server stop and releases the intent', async () => {
  const ctx = await setupTest();

  const row = await db.activityCollection.create({
    avatarID: ctx.viewer.avatar.id,
    status: 'active',
  });

  await handleStopActivityMessage(ctx.context, {
    activityID: row.id,
    avatarID: ctx.viewer.avatar.id,
  });

  const stopped = db.activityCollection.findFirst((query) => query.where({ id: row.id }));

  invariant(stopped !== undefined, 'expected the targeted row to survive');

  expect(stopped.status).toBe('stopped');
  expect(ctx.submitter.flushNow).toHaveBeenCalledExactlyOnceWith(row.id);

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);
});

test('it keeps the intent held when delivery fails, with the local halt already done', async () => {
  const ctx = await setupTest();

  const activity = createMockActivityData({ avatarID: ctx.viewer.avatar.id });

  network.use(mockActivityService.stopActivity.handler(() => HttpResponse.error()));
  ctx.context.setSimulation(ctx.simulation);
  ctx.context.setActivity(activity);
  ctx.simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(ctx.context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(ctx.simulation.activity).toBeNull();
  expect(ctx.context.getActivity()).toBeNull();

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([
    {
      activityID: activity.id,
      avatarID: activity.avatarID,
    },
  ]);
});

test('it halts nothing but still delivers when no simulation is installed', async () => {
  const ctx = await setupTest();

  const row = await db.activityCollection.create({
    avatarID: ctx.viewer.avatar.id,
    status: 'active',
  });

  const beforeStop = ctx.context.getStopSignal();

  await handleStopActivityMessage(ctx.context, {
    activityID: row.id,
    avatarID: ctx.viewer.avatar.id,
  });

  expect(beforeStop.aborted).toBeTrue();

  const stopped = db.activityCollection.findFirst((query) => query.where({ id: row.id }));

  invariant(stopped !== undefined, 'expected the targeted row to survive');

  expect(stopped.status).toBe('stopped');
});

test('it ignores a stop naming an older activity than the live one', async () => {
  const ctx = await setupTest();

  const live = createMockActivityData({ avatarID: ctx.viewer.avatar.id });

  ctx.context.setSimulation(ctx.simulation);
  ctx.context.setActivity(live);
  ctx.simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  const beforeStop = ctx.context.getStopSignal();

  await handleStopActivityMessage(ctx.context, {
    activityID: 'activity_older',
    avatarID: live.avatarID,
  });

  expect(ctx.context.getSimulation()).toBe(ctx.simulation);
  expect(ctx.context.getActivity()).toStrictEqual(live);
  expect(beforeStop.aborted).toBeFalse();

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);
});

test('it stops the live run when the stop names the run it chained on from', async () => {
  const ctx = await setupTest();

  const live = createMockActivityData({
    avatarID: ctx.viewer.avatar.id,
    predecessorActivityID: 'activity_ended',
    startKey: buildContinuationStartKey('activity_ended'),
  });

  ctx.context.setSimulation(ctx.simulation);
  ctx.context.setActivity(live);
  ctx.simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(ctx.context, {
    activityID: 'activity_ended',
    avatarID: live.avatarID,
  });

  expect(ctx.simulation.activity).toBeNull();
  expect(ctx.context.getActivity()).toBeNull();
  expect(ctx.submitter.flushNow).toHaveBeenCalledExactlyOnceWith(live.id);
});

test('it ignores a late stop for the run before one the player started', async () => {
  const ctx = await setupTest();

  const live = createMockActivityData({
    avatarID: ctx.viewer.avatar.id,
    predecessorActivityID: 'activity_ended',
    startKey: 'start_activity_chosen',
  });

  ctx.context.setSimulation(ctx.simulation);
  ctx.context.setActivity(live);
  ctx.simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(ctx.context, {
    activityID: 'activity_ended',
    avatarID: live.avatarID,
  });

  expect(ctx.context.getSimulation()).toBe(ctx.simulation);
  expect(ctx.context.getActivity()).toStrictEqual(live);
  expect(ctx.submitter.flushNow).not.toHaveBeenCalled();
});
