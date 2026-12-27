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

test('it halts the live simulation and clears the runtime', async () => {
  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ submitter });
  const simulation = createSimulation();
  const activity = createMockActivityData();

  context.setSimulation(simulation);
  context.setActivity(activity);
  simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(simulation.activity).toBeNull();
  expect(context.getActivity()).toBeNull();
});

test('it replaces the stopped simulation with a fresh empty one', async () => {
  const context = createStubWorkerContext({ submitter: createStubSubmitter() });
  const simulation = createSimulation();
  const activity = createMockActivityData();

  context.setSimulation(simulation);
  context.setActivity(activity);
  simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  const replacement = context.getSimulation();

  expect(replacement).not.toBe(simulation);

  expect(replacement.getSnapshot()).toStrictEqual({
    failureAction: ActivityFailureAction.Abort,
  });
});

test('it broadcasts a cleared snapshot to every connection', async () => {
  const context = createStubWorkerContext({ submitter: createStubSubmitter() });
  const simulation = createSimulation();
  const activity = createMockActivityData();

  context.setSimulation(simulation);
  context.setActivity(activity);
  simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(context.getBroadcasts()).toPartiallyContain({
    state: { failureAction: ActivityFailureAction.Abort },
    type: WorkerMessageType.SimulationUpdate,
  });
});

test('it resets the reward-slot ledger', async () => {
  const context = createStubWorkerContext({ submitter: createStubSubmitter() });
  const activity = createMockActivityData();

  context.setActivity(activity);
  context.recordRewardSlots(activity.id, { count: 2, version: 1 });

  await handleStopActivityMessage(context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(context.getRewardSlotLedger()).toStrictEqual({ activityID: null, entries: [] });
});

test('it aborts a signal captured before the stop, leaving one captured after unaffected', async () => {
  const context = createStubWorkerContext({ submitter: createStubSubmitter() });
  const activity = createMockActivityData();

  context.setActivity(activity);

  const beforeStop = context.getStopSignal();

  await handleStopActivityMessage(context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(beforeStop.aborted).toBeTrue();
  expect(context.getStopSignal().aborted).toBeFalse();
});

test('it delivers the targeted server stop and releases the intent', async () => {
  const viewer = await createViewer();
  const row = await db.activityCollection.create({ avatarID: viewer.avatar.id, status: 'active' });
  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ client, submitter });

  await handleStopActivityMessage(context, { activityID: row.id, avatarID: viewer.avatar.id });

  const stopped = db.activityCollection.findFirst((query) => query.where({ id: row.id }));

  invariant(stopped !== undefined, 'expected the targeted row to survive');

  expect(stopped.status).toBe('stopped');
  expect(submitter.flushNow).toHaveBeenCalledExactlyOnceWith(row.id);

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);
});

test('it keeps the intent held when delivery fails, with the local halt already done', async () => {
  network.use(mockActivityService.stopActivity.handler(() => HttpResponse.error()));

  const context = createStubWorkerContext({ submitter: createStubSubmitter() });
  const simulation = createSimulation();
  const activity = createMockActivityData();

  context.setSimulation(simulation);
  context.setActivity(activity);
  simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(context, {
    activityID: activity.id,
    avatarID: activity.avatarID,
  });

  expect(simulation.activity).toBeNull();
  expect(context.getActivity()).toBeNull();

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([
    {
      activityID: activity.id,
      avatarID: activity.avatarID,
    },
  ]);
});

test('it halts nothing but still delivers when no simulation is installed', async () => {
  const viewer = await createViewer();
  const row = await db.activityCollection.create({ avatarID: viewer.avatar.id, status: 'active' });
  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', viewer.user.id);

  const context = createStubWorkerContext({ client, submitter: createStubSubmitter() });
  const beforeStop = context.getStopSignal();

  await handleStopActivityMessage(context, { activityID: row.id, avatarID: viewer.avatar.id });

  expect(beforeStop.aborted).toBeTrue();

  const stopped = db.activityCollection.findFirst((query) => query.where({ id: row.id }));

  invariant(stopped !== undefined, 'expected the targeted row to survive');

  expect(stopped.status).toBe('stopped');
});

test('it ignores a stop naming an older activity than the live one', async () => {
  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ submitter });
  const simulation = createSimulation();
  const live = createMockActivityData();

  context.setSimulation(simulation);
  context.setActivity(live);
  simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  const beforeStop = context.getStopSignal();

  await handleStopActivityMessage(context, {
    activityID: 'activity_older',
    avatarID: live.avatarID,
  });

  expect(context.getSimulation()).toBe(simulation);
  expect(context.getActivity()).toStrictEqual(live);
  expect(beforeStop.aborted).toBeFalse();

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);
});

test('it stops the live run when the stop names the run it chained on from', async () => {
  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ submitter });
  const simulation = createSimulation();

  const live = createMockActivityData({
    predecessorActivityID: 'activity_ended',
    startKey: buildContinuationStartKey('activity_ended'),
  });

  context.setSimulation(simulation);
  context.setActivity(live);
  simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(context, {
    activityID: 'activity_ended',
    avatarID: live.avatarID,
  });

  expect(simulation.activity).toBeNull();
  expect(context.getActivity()).toBeNull();
  expect(submitter.flushNow).toHaveBeenCalledExactlyOnceWith(live.id);
});

test('it ignores a late stop for the run before one the player started', async () => {
  const submitter = createStubSubmitter();
  const context = createStubWorkerContext({ submitter });
  const simulation = createSimulation();

  const live = createMockActivityData({
    predecessorActivityID: 'activity_ended',
    startKey: 'start_activity_chosen',
  });

  context.setSimulation(simulation);
  context.setActivity(live);
  simulation.startActivity(createMockAvatarData(), createMockActivityInput());

  await handleStopActivityMessage(context, {
    activityID: 'activity_ended',
    avatarID: live.avatarID,
  });

  expect(context.getSimulation()).toBe(simulation);
  expect(context.getActivity()).toStrictEqual(live);
  expect(submitter.flushNow).not.toHaveBeenCalled();
});
